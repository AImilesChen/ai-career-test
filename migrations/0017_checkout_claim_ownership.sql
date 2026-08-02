-- Adds generation ownership to checkout idempotency claims.
-- A stale request may no longer overwrite or delete a successor claim.
ALTER TABLE idempotency_keys ADD COLUMN claim_token TEXT;
CREATE INDEX IF NOT EXISTS idx_idempotency_keys_claim_token ON idempotency_keys(key, claim_token);

-- Add-on ownership is user+assessment scoped. Refuse deployment if legacy data
-- already contains more than one payable add-on for the same entitlement.
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_addon_per_user_assessment
ON orders(user_id, assessment_id)
WHERE plan = 'report_to_resume_addon'
  AND user_id IS NOT NULL
  AND status IN ('checkout_pending', 'processing', 'paid', 'fulfilled')
  AND entitlement IN ('pending', 'active');

-- Adopt any still-payable checkout created by the previous random-key worker.
-- This prevents the first request after deployment from opening a second session.
INSERT OR IGNORE INTO idempotency_keys (key, created_at, status, response, claim_token)
SELECT
  'checkout:' || o.user_id || ':' || o.assessment_id || ':report_to_resume_addon:addon-current',
  k.created_at,
  200,
  json_object(
    'url', json_extract(k.response, '$.url'),
    'checkoutSessionId', o.checkout_session_id,
    'originalOrderId', o.original_order_id
  ),
  'bridge-' || lower(hex(randomblob(16)))
FROM orders o
JOIN idempotency_keys k
  ON k.response IS NOT NULL
 AND instr(k.response, o.checkout_session_id) > 0
WHERE o.plan = 'report_to_resume_addon'
  AND o.user_id IS NOT NULL
  AND o.status = 'checkout_pending'
  AND o.entitlement = 'pending'
  AND k.created_at = (
    SELECT MAX(k2.created_at)
    FROM idempotency_keys k2
    WHERE k2.response IS NOT NULL
      AND instr(k2.response, o.checkout_session_id) > 0
  );
