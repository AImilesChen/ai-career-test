PRAGMA foreign_keys = ON;

CREATE TABLE job_feed_workspace_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assessment_id TEXT NOT NULL,
  provider_job_id TEXT NOT NULL,
  target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK(length(title) <= 160),
  company_name TEXT NOT NULL CHECK(length(company_name) <= 160),
  location TEXT NOT NULL CHECK(length(location) <= 240),
  description TEXT NOT NULL CHECK(length(description) <= 6000),
  provider_url TEXT,
  posted_at TEXT,
  preference TEXT NOT NULL CHECK(preference IN ('saved','dismissed')),
  application_status TEXT CHECK(application_status IS NULL OR application_status IN ('saved','applied','interviewing','offer','rejected','withdrawn')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, provider_job_id)
);
CREATE INDEX idx_job_feed_workspace_owner ON job_feed_workspace_items(user_id, preference, updated_at DESC);
