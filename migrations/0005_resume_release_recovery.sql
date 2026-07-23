-- Stage 07 release recovery: detach claimed commerce from expiring anonymous auth
-- sessions and fence idempotency retries with a per-attempt lease token.
PRAGMA defer_foreign_keys = ON;

ALTER TABLE stripe_webhook_events RENAME TO stripe_webhook_events_legacy;
ALTER TABLE orders RENAME TO orders_legacy;

CREATE TABLE orders (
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

INSERT INTO orders (
  id, checkout_session_id, plan, session_id, user_id, assessment_id,
  amount, currency, status, entitlement, created_at, updated_at
)
SELECT
  id, checkout_session_id, plan, session_id, user_id, assessment_id,
  amount, currency, status, entitlement, created_at, updated_at
FROM orders_legacy;

CREATE TABLE stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('processing', 'processed', 'failed')),
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO stripe_webhook_events (
  event_id, event_type, status, order_id, error, created_at, updated_at
)
SELECT event_id, event_type, status, order_id, error, created_at, updated_at
FROM stripe_webhook_events_legacy;

DROP TABLE stripe_webhook_events_legacy;
DROP TABLE orders_legacy;

CREATE INDEX idx_orders_checkout_session ON orders(checkout_session_id);
CREATE INDEX idx_orders_session ON orders(session_id);
CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_assessment ON orders(assessment_id);
CREATE INDEX idx_stripe_webhook_events_status_updated
  ON stripe_webhook_events(status, updated_at);
CREATE INDEX idx_stripe_webhook_events_order
  ON stripe_webhook_events(order_id);

ALTER TABLE resume_idempotency_keys ADD COLUMN lease_token TEXT;

PRAGMA foreign_key_check;
