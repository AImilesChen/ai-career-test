-- Batch 4 additive support for explicit career/job targeting, private exports and exact idempotent replay.
ALTER TABLE resume_projects_v2 ADD COLUMN target_career_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL;
ALTER TABLE resume_projects_v2 ADD COLUMN target_job_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL;
CREATE INDEX idx_resume_projects_v2_targets ON resume_projects_v2(user_id, target_career_id, target_job_id);
ALTER TABLE resume_generation_jobs_v2 ADD COLUMN response_json TEXT;

CREATE TABLE resume_exports_v2 (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES resume_versions_v2(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('ready','expired','revoked','deleted')),
  download_token_hash TEXT NOT NULL,
  download_expires_at TEXT NOT NULL,
  object_delete_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_resume_exports_v2_owner ON resume_exports_v2(user_id, created_at);
CREATE INDEX idx_resume_exports_v2_retention ON resume_exports_v2(object_delete_at, status);
PRAGMA foreign_key_check;
