-- Persist the Stripe operation generation separately from transient D1 claim ownership.
-- Retrying or taking over a stale claim must reuse the exact same Stripe
-- Idempotency-Key, expires_at and metadata parameters.
ALTER TABLE idempotency_keys ADD COLUMN stripe_token TEXT;
ALTER TABLE idempotency_keys ADD COLUMN stripe_expires_at INTEGER;
ALTER TABLE idempotency_keys ADD COLUMN stripe_original_order_id TEXT;

UPDATE idempotency_keys
SET stripe_token = lower(hex(randomblob(16)))
WHERE stripe_token IS NULL;

-- If a canonical claim already exists without a response but its order was
-- persisted, adopt that exact Stripe session instead of ignoring it on PK conflict.
UPDATE idempotency_keys
SET
  status = 200,
  response = (
    SELECT json_object(
      'url', (
        SELECT json_extract(k.response, '$.url')
        FROM idempotency_keys k
        WHERE k.response IS NOT NULL
          AND instr(k.response, o.checkout_session_id) > 0
        ORDER BY k.created_at DESC
        LIMIT 1
      ),
      'checkoutSessionId', o.checkout_session_id,
      'originalOrderId', o.original_order_id
    )
    FROM orders o
    WHERE idempotency_keys.key = 'checkout:' || o.user_id || ':' || o.assessment_id || ':report_to_resume_addon:addon-current'
      AND o.plan = 'report_to_resume_addon'
      AND o.user_id IS NOT NULL
      AND o.status = 'checkout_pending'
      AND o.entitlement = 'pending'
    LIMIT 1
  ),
  claim_token = 'bridge-' || lower(hex(randomblob(16))),
  stripe_original_order_id = (
    SELECT o.original_order_id
    FROM orders o
    WHERE idempotency_keys.key = 'checkout:' || o.user_id || ':' || o.assessment_id || ':report_to_resume_addon:addon-current'
      AND o.plan = 'report_to_resume_addon'
      AND o.user_id IS NOT NULL
      AND o.status = 'checkout_pending'
      AND o.entitlement = 'pending'
    LIMIT 1
  )
WHERE response IS NULL
  AND EXISTS (
    SELECT 1
    FROM orders o
    WHERE idempotency_keys.key = 'checkout:' || o.user_id || ':' || o.assessment_id || ':report_to_resume_addon:addon-current'
      AND o.plan = 'report_to_resume_addon'
      AND o.user_id IS NOT NULL
      AND o.status = 'checkout_pending'
      AND o.entitlement = 'pending'
  );

-- Recover any payable legacy add-on order whose canonical key is absent. The
-- URL may be null; the worker retrieves the authoritative URL from Stripe.
INSERT OR IGNORE INTO idempotency_keys (
  key, created_at, status, response, claim_token,
  stripe_token, stripe_expires_at, stripe_original_order_id
)
SELECT
  'checkout:' || o.user_id || ':' || o.assessment_id || ':report_to_resume_addon:addon-current',
  CAST(strftime('%s', 'now') AS INTEGER),
  200,
  json_object(
    'url', (
      SELECT json_extract(k.response, '$.url')
      FROM idempotency_keys k
      WHERE k.response IS NOT NULL
        AND instr(k.response, o.checkout_session_id) > 0
      ORDER BY k.created_at DESC
      LIMIT 1
    ),
    'checkoutSessionId', o.checkout_session_id,
    'originalOrderId', o.original_order_id
  ),
  'bridge-' || lower(hex(randomblob(16))),
  'bridge-stripe-' || lower(hex(randomblob(16))),
  CAST(strftime('%s', 'now') AS INTEGER) + (23 * 60 * 60),
  o.original_order_id
FROM orders o
WHERE o.plan = 'report_to_resume_addon'
  AND o.user_id IS NOT NULL
  AND o.status = 'checkout_pending'
  AND o.entitlement = 'pending';
