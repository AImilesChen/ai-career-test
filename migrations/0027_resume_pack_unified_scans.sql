-- Replace the legacy one-role slot plus three rescans model with four flexible ATS scans.
-- Legacy counters remain intact for audit/reconciliation; the new counter is backfilled once.
ALTER TABLE resume_usage_ledger ADD COLUMN ats_scans_used INTEGER NOT NULL DEFAULT 0;

UPDATE resume_usage_ledger
SET ats_scans_used = MIN(4, role_slots_used + rescans_used);

-- Each newly activated order grants its unified scan allowance exactly once. Keep an
-- immutable grant history: the current ledger pointer alone is insufficient because an
-- older order can be replayed after a later purchase. Legacy and non-scan counters are
-- intentionally not rewritten because they remain historical evidence.
CREATE TABLE IF NOT EXISTS resume_allowance_grant_history (
  order_id TEXT PRIMARY KEY,
  subject_key TEXT NOT NULL,
  granted_at TEXT NOT NULL
);

-- Seed orders already granted by the prior trigger, so an old order toggle cannot grant again.
INSERT OR IGNORE INTO resume_allowance_grant_history (order_id, subject_key, granted_at)
SELECT allowance_order_id, subject_key, updated_at
FROM resume_usage_ledger
WHERE allowance_order_id IS NOT NULL;

-- The ledger only remembers the latest grant. Mark every older order that had already
-- reached a terminal paid lifecycle before this migration, including refunded orders,
-- so replaying an old entitlement transition cannot mint another allowance. Pending and
-- processing orders are intentionally excluded because they have not earned a grant yet.
INSERT OR IGNORE INTO resume_allowance_grant_history (order_id, subject_key, granted_at)
SELECT id,
  CASE WHEN user_id IS NOT NULL THEN 'user:' || user_id ELSE 'session:' || session_id END,
  updated_at
FROM orders
WHERE plan IN ('resume', 'report_to_resume_addon')
  AND status IN ('paid', 'fulfilled', 'refunded')
  AND (user_id IS NOT NULL OR session_id IS NOT NULL);

DROP TRIGGER IF EXISTS resume_pack_fresh_allowance_on_activation;
CREATE TRIGGER resume_pack_fresh_allowance_on_activation
AFTER UPDATE OF entitlement ON orders
WHEN OLD.entitlement <> 'active'
  AND NEW.entitlement = 'active'
  AND NEW.plan IN ('resume', 'report_to_resume_addon')
BEGIN
  INSERT OR IGNORE INTO resume_allowance_grant_history (order_id, subject_key, granted_at)
  VALUES (
    NEW.id,
    CASE WHEN NEW.user_id IS NOT NULL THEN 'user:' || NEW.user_id ELSE 'session:' || NEW.session_id END,
    NEW.updated_at
  );

  INSERT INTO resume_usage_ledger (
    subject_key, anonymous_scans_used, role_slots_used, tailoring_used, rescans_used,
    exports_used, entitlement_status, updated_at, allowance_order_id, ats_scans_used
  ) SELECT
    CASE WHEN NEW.user_id IS NOT NULL THEN 'user:' || NEW.user_id ELSE 'session:' || NEW.session_id END,
    0, 0, 0, 0, 0, 'active', NEW.updated_at, NEW.id, 0
  WHERE changes() = 1
  ON CONFLICT(subject_key) DO UPDATE SET
    ats_scans_used = 0,
    tailoring_used = 0,
    exports_used = 0,
    entitlement_status = 'active',
    updated_at = NEW.updated_at,
    allowance_order_id = NEW.id;
END;
