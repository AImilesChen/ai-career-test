-- Preserve paid assessments and report assets when their source login session expires.
-- Parent-table rebuilds can execute child FK actions when a runner wraps migrations
-- in a transaction, so back up every affected relationship and report row first.
PRAGMA foreign_keys = OFF;

DROP TABLE IF EXISTS migration_0006_order_assessment_map;
DROP TABLE IF EXISTS migration_0006_report_jobs_backup;

CREATE TABLE migration_0006_order_assessment_map AS
  SELECT id, assessment_id FROM orders WHERE assessment_id IS NOT NULL;
CREATE TABLE migration_0006_report_jobs_backup AS
  SELECT id, assessment_id, status, message, r2_key, created_at, updated_at,
         delivery_status, delivery_error, delivered_at, order_id, plan, report_version
  FROM report_jobs;

CREATE TABLE assessments_durable (
  id TEXT PRIMARY KEY,
  session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  answers TEXT NOT NULL,
  totals TEXT NOT NULL,
  strongest TEXT NOT NULL,
  matches TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  result_json TEXT,
  algorithm_version TEXT,
  data_version TEXT
);

INSERT INTO assessments_durable (
  id, session_id, user_id, answers, totals, strongest, matches,
  created_at, updated_at, result_json, algorithm_version, data_version
)
SELECT
  id, session_id, user_id, answers, totals, strongest, matches,
  created_at, updated_at, result_json, algorithm_version, data_version
FROM assessments;

DROP TABLE assessments;
ALTER TABLE assessments_durable RENAME TO assessments;

UPDATE orders
SET assessment_id = (SELECT assessment_id FROM migration_0006_order_assessment_map WHERE migration_0006_order_assessment_map.id = orders.id)
WHERE id IN (SELECT id FROM migration_0006_order_assessment_map);

INSERT OR REPLACE INTO report_jobs (
  id, assessment_id, status, message, r2_key, created_at, updated_at,
  delivery_status, delivery_error, delivered_at, order_id, plan, report_version
)
SELECT
  id, assessment_id, status, message, r2_key, created_at, updated_at,
  delivery_status, delivery_error, delivered_at, order_id, plan, report_version
FROM migration_0006_report_jobs_backup;

DROP TABLE migration_0006_order_assessment_map;
DROP TABLE migration_0006_report_jobs_backup;

CREATE INDEX IF NOT EXISTS idx_assessments_session ON assessments(session_id);
CREATE INDEX IF NOT EXISTS idx_assessments_user ON assessments(user_id);

PRAGMA foreign_keys = ON;
