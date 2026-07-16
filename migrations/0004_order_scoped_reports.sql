-- Order-scoped paid report lifecycle. One report asset per paid order.
ALTER TABLE report_jobs ADD COLUMN order_id TEXT REFERENCES orders(id) ON DELETE SET NULL;
ALTER TABLE report_jobs ADD COLUMN plan TEXT CHECK(plan IN ('report', 'resume'));
ALTER TABLE report_jobs ADD COLUMN report_version TEXT NOT NULL DEFAULT 'legacy-v0';

CREATE UNIQUE INDEX IF NOT EXISTS idx_report_jobs_order_unique
  ON report_jobs(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_report_jobs_assessment_active
  ON report_jobs(assessment_id, created_at DESC);
