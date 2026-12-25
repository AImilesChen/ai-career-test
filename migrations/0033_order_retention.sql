-- No changes to existing answers, orders, expiry dates, quotas or session lifetimes.
-- Keep the assessment FK as the stable join for order families and growth plans.
CREATE INDEX IF NOT EXISTS assessments_retention_created ON assessments(created_at);
CREATE INDEX IF NOT EXISTS orders_retention_assessment ON orders(assessment_id);
CREATE INDEX IF NOT EXISTS jobs_retention_updated ON report_jobs(status,updated_at);
CREATE TABLE IF NOT EXISTS report_object_deletions (
  r2_key TEXT PRIMARY KEY, queued_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
);

-- Record a durable deletion intent in the same SQL statement as detaching a PDF.
CREATE TRIGGER IF NOT EXISTS queue_detached_report
AFTER UPDATE OF r2_key ON report_jobs
WHEN OLD.r2_key IS NOT NULL AND NEW.r2_key IS NULL
BEGIN
  INSERT OR IGNORE INTO report_object_deletions(r2_key, queued_at)
    VALUES (OLD.r2_key, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;

-- Backstop against old logout/GC callers. Invalidate credentials even if FK children exist.
CREATE TRIGGER IF NOT EXISTS retain_assessment_session
BEFORE DELETE ON sessions
WHEN EXISTS (SELECT 1 FROM assessments WHERE session_id=OLD.id)
  AND NOT EXISTS (
    SELECT 1 FROM sqlite_master WHERE type='table' AND name='assessments'
      AND lower(sql) LIKE '%session_id text references sessions(id) on delete set null%'
  )
BEGIN
  UPDATE sessions SET expires_at=0, csrf_token='', email=NULL, name=NULL, picture=NULL WHERE id=OLD.id;
  SELECT RAISE(IGNORE);
END;

CREATE TRIGGER IF NOT EXISTS retain_order_assessment
BEFORE DELETE ON assessments
WHEN EXISTS (SELECT 1 FROM orders WHERE assessment_id=OLD.id)
  OR EXISTS (SELECT 1 FROM report_jobs WHERE assessment_id=OLD.id AND r2_key IS NOT NULL)
  OR EXISTS (SELECT 1 FROM growth_action_plans WHERE source_assessment_id=OLD.id)
  OR EXISTS (SELECT 1 FROM growth_entitlement_activations WHERE source_assessment_id=OLD.id)
BEGIN
  SELECT RAISE(IGNORE);
END;
