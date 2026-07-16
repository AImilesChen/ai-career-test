-- Preserve orders independently of ephemeral sessions.
-- D1/SQLite requires a table rebuild to change an existing foreign-key action.
PRAGMA foreign_keys = OFF;

-- Keep child links even if a migration runner wraps this file in a transaction,
-- where changing foreign_keys can be ignored and DROP TABLE can run FK actions.
DROP TABLE IF EXISTS migration_0005_report_job_order_map;
DROP TABLE IF EXISTS migration_0005_webhook_order_map;

CREATE TABLE migration_0005_report_job_order_map AS
  SELECT id, order_id FROM report_jobs WHERE order_id IS NOT NULL;
CREATE TABLE migration_0005_webhook_order_map AS
  SELECT event_id, order_id FROM stripe_webhook_events WHERE order_id IS NOT NULL;

CREATE TABLE orders_durable (
  id TEXT PRIMARY KEY,
  checkout_session_id TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL CHECK(plan IN ('report', 'resume')),
  session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  assessment_id TEXT REFERENCES assessments(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('checkout_pending', 'processing', 'paid', 'fulfilled', 'failed', 'refunded')),
  entitlement TEXT NOT NULL CHECK(entitlement IN ('pending', 'active', 'revoked')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO orders_durable (
  id, checkout_session_id, plan, session_id, user_id, assessment_id,
  amount, currency, status, entitlement, created_at, updated_at
)
SELECT
  id, checkout_session_id, plan, session_id, user_id, assessment_id,
  amount, currency, status, entitlement, created_at, updated_at
FROM orders;

DROP TABLE orders;
ALTER TABLE orders_durable RENAME TO orders;

UPDATE report_jobs
SET order_id = (SELECT order_id FROM migration_0005_report_job_order_map WHERE migration_0005_report_job_order_map.id = report_jobs.id)
WHERE id IN (SELECT id FROM migration_0005_report_job_order_map);
UPDATE stripe_webhook_events
SET order_id = (SELECT order_id FROM migration_0005_webhook_order_map WHERE migration_0005_webhook_order_map.event_id = stripe_webhook_events.event_id)
WHERE event_id IN (SELECT event_id FROM migration_0005_webhook_order_map);
DROP TABLE migration_0005_report_job_order_map;
DROP TABLE migration_0005_webhook_order_map;

CREATE INDEX IF NOT EXISTS idx_orders_checkout_session ON orders(checkout_session_id);
CREATE INDEX IF NOT EXISTS idx_orders_session ON orders(session_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_assessment ON orders(assessment_id);

PRAGMA foreign_keys = ON;
PRAGMA foreign_key_check;
