-- P0 closure: durable Stripe event idempotency and report email delivery state.
-- Applied once by Wrangler's D1 migration ledger.
ALTER TABLE report_jobs ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'pending'
  CHECK(delivery_status IN ('pending', 'sent', 'failed'));
ALTER TABLE report_jobs ADD COLUMN delivery_error TEXT;
ALTER TABLE report_jobs ADD COLUMN delivered_at TEXT;

CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('processing', 'processed', 'failed')),
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_status_updated
  ON stripe_webhook_events(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_order
  ON stripe_webhook_events(order_id);
