-- Batch 4 P1 blocker repair: fenced idempotent writes, aggregate CAS, and evidence confirmation CAS.
CREATE TABLE resume_idempotency_v2 (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  operation TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','completed')),
  lease_token TEXT NOT NULL,
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, idempotency_key)
);
CREATE INDEX idx_resume_idempotency_v2_status ON resume_idempotency_v2(status, updated_at);

-- Each domain transaction inserts a fence first. The trigger turns a missing/stolen lease into
-- an abort, so D1 rolls back every later DB effect in the batch instead of accepting zero rows.
CREATE TABLE resume_lease_fences (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  lease_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  delete_at TEXT NOT NULL
);
CREATE INDEX idx_resume_lease_fences_retention ON resume_lease_fences(delete_at);
CREATE TRIGGER resume_require_current_lease
BEFORE INSERT ON resume_lease_fences
WHEN NOT EXISTS (
  SELECT 1 FROM resume_idempotency_v2 i
  WHERE i.user_id=NEW.user_id AND i.idempotency_key=NEW.idempotency_key
    AND i.request_hash=NEW.request_hash AND i.lease_token=NEW.lease_token AND i.status='pending'
)
BEGIN SELECT RAISE(ABORT, 'resume_lease_lost'); END;

ALTER TABLE resume_evidence_items ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE resume_evidence_items ADD COLUMN updated_at TEXT;
UPDATE resume_evidence_items SET updated_at=created_at WHERE updated_at IS NULL;
CREATE INDEX idx_resume_evidence_confirmation ON resume_evidence_items(user_id, project_id, confirmed, version);

-- Draft replacement writes use an unpredictable token, not a timestamp, as their CAS guard.
ALTER TABLE resume_projects_v2 ADD COLUMN draft_write_token TEXT;

-- Completion is a commit marker. These checks make a failed child/project CAS or guarded insert
-- abort the complete D1 batch, including aggregate project revision changes and usage rows.
CREATE TRIGGER resume_idempotency_requires_committed_effect
BEFORE UPDATE OF status, response_json ON resume_idempotency_v2
WHEN NEW.status='completed' AND (
  (NEW.operation='project-create' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=json_extract(NEW.response_json,'$.id') AND user_id=NEW.user_id)) OR
  (NEW.operation LIKE 'project-patch:%' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,15) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.project.version') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))) OR
  (NEW.operation LIKE 'draft:%' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,7) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.version') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))) OR
  (NEW.operation LIKE 'suggestion-patch:%' AND (
    NOT EXISTS (SELECT 1 FROM resume_suggestions_v2 WHERE id=substr(NEW.operation,18) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.suggestion.version')) OR
    NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=json_extract(NEW.response_json,'$.projectId') AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.projectVersion') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))
  )) OR
  (NEW.operation LIKE 'evidence-confirm:%' AND (
    NOT EXISTS (SELECT 1 FROM resume_evidence_items WHERE id=substr(NEW.operation,18) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.evidence.version') AND confirmed=1) OR
    NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=json_extract(NEW.response_json,'$.projectId') AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.projectVersion') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))
  )) OR
  (NEW.operation LIKE 'version:%' AND (
    NOT EXISTS (SELECT 1 FROM resume_versions_v2 WHERE id=json_extract(NEW.response_json,'$.id') AND user_id=NEW.user_id) OR
    NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,9) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.projectVersion') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))
  )) OR
  (NEW.operation LIKE 'export:%' AND NOT EXISTS (
    SELECT 1 FROM resume_exports_v2 e JOIN resume_projects_v2 p ON p.id=e.project_id AND p.user_id=e.user_id
    WHERE e.id=json_extract(NEW.response_json,'$.id') AND e.user_id=NEW.user_id AND e.status='ready'
      AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>NEW.updated_at
  )) OR
  (NEW.operation LIKE 'project-delete:%' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,16) AND user_id=NEW.user_id AND status='deletion_requested' AND draft_write_token=json_extract(NEW.response_json,'$.commitToken')))
)
BEGIN SELECT RAISE(ABORT, 'resume_idempotency_effect_missing'); END;

PRAGMA foreign_key_check;
