-- Batch5 additive support for deterministic Cover Letter drafts, CAS, exact replay and private PDF exports.
ALTER TABLE cover_letter_projects ADD COLUMN selected_evidence_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE cover_letter_projects ADD COLUMN draft_write_token TEXT;
ALTER TABLE cover_letter_sections ADD COLUMN created_at TEXT;
ALTER TABLE cover_letter_sections ADD COLUMN updated_at TEXT;
ALTER TABLE cover_letter_suggestions ADD COLUMN created_at TEXT;
ALTER TABLE cover_letter_suggestions ADD COLUMN updated_at TEXT;

CREATE TABLE cover_letter_idempotency (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  operation TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','completed')),
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, idempotency_key)
);
CREATE INDEX idx_cover_letter_idempotency_retention ON cover_letter_idempotency(updated_at);

CREATE TABLE cover_letter_exports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES cover_letter_versions(id) ON DELETE CASCADE,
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
CREATE INDEX idx_cover_letter_exports_owner ON cover_letter_exports(user_id, created_at);
CREATE INDEX idx_cover_letter_exports_retention ON cover_letter_exports(object_delete_at, status);
PRAGMA foreign_key_check;
