-- Support exact account-level ATS scan top-ups without negative usage counters.
-- A fresh paid Resume Pack always starts a new standard four-scan generation.
ALTER TABLE resume_usage_ledger
ADD COLUMN ats_scans_limit INTEGER NOT NULL DEFAULT 4 CHECK (ats_scans_limit >= 4);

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
    exports_used, entitlement_status, updated_at, allowance_order_id, ats_scans_used,
    ats_scans_limit
  ) SELECT
    CASE WHEN NEW.user_id IS NOT NULL THEN 'user:' || NEW.user_id ELSE 'session:' || NEW.session_id END,
    0, 0, 0, 0, 0, 'active', NEW.updated_at, NEW.id, 0, 4
  WHERE changes() = 1
  ON CONFLICT(subject_key) DO UPDATE SET
    ats_scans_used = 0,
    ats_scans_limit = 4,
    tailoring_used = 0,
    exports_used = 0,
    entitlement_status = 'active',
    updated_at = NEW.updated_at,
    allowance_order_id = NEW.id;
END;
