-- Production remediation: additive state and durable state machines.
-- Rebuild orders because SQLite cannot widen the original plan CHECK constraint.
PRAGMA defer_foreign_keys = ON;
ALTER TABLE stripe_webhook_events RENAME TO stripe_webhook_events_pre_remediation;
ALTER TABLE orders RENAME TO orders_pre_remediation;

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  checkout_session_id TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL CHECK(plan IN ('report','resume','report_to_resume_addon')),
  session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  assessment_id TEXT REFERENCES assessments(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('checkout_pending','processing','paid','fulfilled','failed','refunded')),
  entitlement TEXT NOT NULL CHECK(entitlement IN ('pending','active','revoked')),
  original_order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  payment_intent_id TEXT UNIQUE,
  fulfilled_at TEXT,
  refund_status TEXT NOT NULL DEFAULT 'none' CHECK(refund_status IN ('none','pending','processing','failed','refunded')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO orders (id,checkout_session_id,plan,session_id,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at)
SELECT id,checkout_session_id,plan,session_id,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at FROM orders_pre_remediation;

CREATE TABLE stripe_webhook_events (
  event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('processing','processed','failed')),
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
INSERT INTO stripe_webhook_events SELECT * FROM stripe_webhook_events_pre_remediation;
DROP TABLE stripe_webhook_events_pre_remediation;
DROP TABLE orders_pre_remediation;
CREATE INDEX idx_orders_checkout_session ON orders(checkout_session_id);
CREATE INDEX idx_orders_session ON orders(session_id);
CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_assessment ON orders(assessment_id);
CREATE INDEX idx_orders_original ON orders(original_order_id);
CREATE UNIQUE INDEX idx_one_pending_addon_per_base ON orders(original_order_id) WHERE plan='report_to_resume_addon' AND status IN ('checkout_pending','processing','paid','fulfilled');
CREATE INDEX idx_stripe_webhook_events_status_updated ON stripe_webhook_events(status,updated_at);
CREATE INDEX idx_stripe_webhook_events_order ON stripe_webhook_events(order_id);

ALTER TABLE report_jobs RENAME TO report_jobs_pre_remediation;
CREATE TABLE report_jobs (
  id TEXT PRIMARY KEY,
  assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK(status IN ('queued','generating','retry_wait','ready','failed','failed_final')),
  message TEXT, r2_key TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK(delivery_status IN ('pending','sent','failed')),
  delivery_error TEXT, delivered_at TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 3),
  next_attempt_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
INSERT INTO report_jobs (id,assessment_id,status,message,r2_key,delivery_status,delivery_error,delivered_at,created_at,updated_at)
SELECT id,assessment_id,status,message,r2_key,delivery_status,delivery_error,delivered_at,created_at,updated_at FROM report_jobs_pre_remediation;
DROP TABLE report_jobs_pre_remediation;
CREATE INDEX idx_report_jobs_assessment ON report_jobs(assessment_id);
CREATE INDEX idx_report_jobs_order ON report_jobs(order_id);
CREATE UNIQUE INDEX idx_report_jobs_one_per_order ON report_jobs(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX idx_report_jobs_retry ON report_jobs(status,next_attempt_at);

CREATE TABLE coach_ledgers (
  assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK(used_count BETWEEN 0 AND 5),
  reserved_count INTEGER NOT NULL DEFAULT 0 CHECK(reserved_count BETWEEN 0 AND 5),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','frozen')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(assessment_id,user_id),
  CHECK(used_count + reserved_count <= 5)
);
CREATE TABLE coach_questions (
  id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, question_hash TEXT NOT NULL, intent_code TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('reserved','processing','answered','failed','cancelled')),
  answer TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, answered_at TEXT, expires_at TEXT NOT NULL,
  UNIQUE(assessment_id,idempotency_key,question_hash)
);
CREATE INDEX idx_coach_questions_owner ON coach_questions(user_id,assessment_id,created_at);
CREATE INDEX idx_coach_questions_retention ON coach_questions(expires_at);

CREATE TABLE job_feed_cache (
  cache_key TEXT PRIMARY KEY, provider TEXT NOT NULL CHECK(provider='adzuna'), payload TEXT NOT NULL,
  fetched_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE INDEX idx_job_feed_cache_expiry ON job_feed_cache(expires_at);

CREATE TABLE refund_outbox (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  report_job_id TEXT REFERENCES report_jobs(id) ON DELETE SET NULL,
  reason TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','processing','failed','manual_action','refunded')),
  attempts INTEGER NOT NULL DEFAULT 0, stripe_refund_id TEXT UNIQUE, last_error_code TEXT,
  next_attempt_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(order_id,reason)
);
CREATE INDEX idx_refund_outbox_work ON refund_outbox(status,next_attempt_at);
PRAGMA foreign_key_check;
