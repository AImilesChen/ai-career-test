-- Resume Health V2 is an additive sidecar. It does not alter the canonical ATS scan graph.
CREATE TABLE IF NOT EXISTS resume_health_runs (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL UNIQUE,
  document_id TEXT NOT NULL,
  owner_session_id TEXT,
  owner_user_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('analyzing','ready','partial','failed')),
  ai_status TEXT NOT NULL CHECK (ai_status IN ('not_requested', 'pending', 'ready', 'unavailable', 'invalid')),
  has_job_description INTEGER NOT NULL DEFAULT 0 CHECK (has_job_description IN (0,1)),
  rules_version TEXT NOT NULL,
  source_checksum TEXT NOT NULL,
  context_checksum TEXT NOT NULL,
  lease_token TEXT NOT NULL,
  summary_json TEXT NOT NULL DEFAULT '{}',
  delete_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE,
  FOREIGN KEY (document_id) REFERENCES resume_documents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS resume_health_findings (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  analysis_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('consistency','clarity','chronology','duplication','target_context')),
  severity TEXT NOT NULL CHECK (severity IN ('high','medium','low')),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL CHECK (source IN ('deterministic','ai')),
  lease_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES resume_health_runs(id) ON DELETE CASCADE,
  FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_resume_health_runs_owner_user ON resume_health_runs(owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_resume_health_runs_owner_session ON resume_health_runs(owner_session_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_resume_health_findings_run ON resume_health_findings(run_id, severity, created_at);
CREATE INDEX IF NOT EXISTS idx_resume_health_findings_lease ON resume_health_findings(run_id, lease_token);

-- Canonical deletion anonymizes an analysis instead of removing it. This additive
-- trigger keeps sidecar data inside the existing deletion guarantee without changing
-- the frozen deleteScan implementation.
CREATE TRIGGER IF NOT EXISTS delete_resume_health_after_analysis_tombstone
AFTER UPDATE OF status ON analyses
WHEN NEW.status = 'deleted' AND OLD.status <> 'deleted'
BEGIN
  DELETE FROM resume_health_runs WHERE analysis_id = NEW.id;
END;
