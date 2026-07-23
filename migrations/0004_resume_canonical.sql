-- Canonical Resume API storage. Additive only: safe alongside existing commerce records.
-- D1 migration ledger applies this file once; all objects remain private in RESUME_BUCKET.

CREATE TABLE IF NOT EXISTS resume_documents (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  anonymous_scan_key_hash TEXT,
  r2_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  declared_mime TEXT NOT NULL,
  detected_mime TEXT,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0 AND size_bytes <= 10485760),
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('upload_ready','uploading','quarantined','parsing','parsed','parse_failed','delete_queued','deleted')),
  parser_version TEXT,
  safe_error_code TEXT,
  page_count INTEGER,
  parsed_text_bytes INTEGER,
  parsed_text TEXT,
  delete_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resume_documents_owner_session ON resume_documents(owner_session_id);
CREATE INDEX IF NOT EXISTS idx_resume_documents_owner_user ON resume_documents(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_resume_documents_cleanup ON resume_documents(status, delete_at);

CREATE TABLE IF NOT EXISTS parse_jobs (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('queued','parsing','ready','failed')),
  parser_version TEXT NOT NULL,
  safe_error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_parse_jobs_document ON parse_jobs(document_id, created_at);

CREATE TABLE IF NOT EXISTS job_descriptions (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL,
  encrypted_text TEXT NOT NULL,
  normalized_hash TEXT NOT NULL,
  requirements_json TEXT NOT NULL,
  delete_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_descriptions_scan ON job_descriptions(scan_id);

CREATE TABLE IF NOT EXISTS analyses (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
  owner_session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  anonymous_scan_key_hash TEXT,
  status TEXT NOT NULL CHECK(status IN ('scan_ready','no_jd_result','jd_mapped_result','delete_queued','deleted')),
  diagnostic_json TEXT NOT NULL,
  rules_version TEXT NOT NULL,
  source_checksum TEXT NOT NULL,
  requires_pack INTEGER NOT NULL DEFAULT 0 CHECK(requires_pack IN (0, 1)),
  delete_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analyses_owner_session ON analyses(owner_session_id);
CREATE INDEX IF NOT EXISTS idx_analyses_owner_user ON analyses(owner_user_id);

CREATE TABLE IF NOT EXISTS evidence_mappings (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  jd_requirement_id TEXT,
  resume_span_ids TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('supported','missing_wording','missing_evidence','ambiguous')),
  rationale TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_evidence_analysis ON evidence_mappings(analysis_id);

CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  source_span_ids TEXT NOT NULL,
  jd_requirement_ids TEXT NOT NULL,
  source_text TEXT NOT NULL,
  proposed_text TEXT NOT NULL,
  rationale TEXT NOT NULL,
  decision TEXT NOT NULL DEFAULT 'proposed' CHECK(decision IN ('proposed','accepted','rejected')),
  policy_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_suggestions_analysis ON suggestions(analysis_id);

CREATE TABLE IF NOT EXISTS versions (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  parent_version_id TEXT REFERENCES versions(id) ON DELETE SET NULL,
  content_hash TEXT NOT NULL,
  content_text TEXT NOT NULL,
  accepted_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('version_ready','rescanned','exported','revoked','deleted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_analysis ON versions(analysis_id);

CREATE TABLE IF NOT EXISTS exports (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  template TEXT NOT NULL CHECK(template IN ('modern','classic','minimal')),
  format TEXT NOT NULL CHECK(format IN ('pdf','docx')),
  content_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('queued','ready','failed','expired','revoked')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_exports_version ON exports(version_id);
CREATE INDEX IF NOT EXISTS idx_exports_analysis ON exports(analysis_id);

CREATE TABLE IF NOT EXISTS resume_usage_ledger (
  subject_key TEXT PRIMARY KEY,
  anonymous_scans_used INTEGER NOT NULL DEFAULT 0,
  role_slots_used INTEGER NOT NULL DEFAULT 0,
  tailoring_used INTEGER NOT NULL DEFAULT 0,
  rescans_used INTEGER NOT NULL DEFAULT 0,
  exports_used INTEGER NOT NULL DEFAULT 0,
  entitlement_status TEXT NOT NULL DEFAULT 'none' CHECK(entitlement_status IN ('none','active','revoked')),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deletion_jobs (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL UNIQUE REFERENCES analyses(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed')),
  requested_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS resume_idempotency_keys (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status INTEGER,
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(scope, key)
);

CREATE TABLE IF NOT EXISTS resume_audit_logs (
  id TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  actor_subject TEXT NOT NULL,
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resume_audit_resource ON resume_audit_logs(resource_type, resource_id, created_at);

-- R2 deletion is an idempotent outbox. Tombstones commit before object removal;
-- cron retries cleanup interrupted by Worker termination.
CREATE TABLE IF NOT EXISTS resume_object_deletions (
  r2_key TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','completed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_resume_object_deletions_queue ON resume_object_deletions(status, created_at);

CREATE TABLE IF NOT EXISTS resume_upload_events (
  id TEXT PRIMARY KEY,
  subject_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resume_upload_events_subject ON resume_upload_events(subject_key, created_at);
