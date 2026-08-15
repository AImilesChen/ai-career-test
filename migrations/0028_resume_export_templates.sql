-- Expand canonical resume export templates to match the public Version & Export UI.
ALTER TABLE exports RENAME TO exports_legacy;

CREATE TABLE exports (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  template TEXT NOT NULL CHECK(template IN (
    'modern','classic','minimal','executive','tech','career-switcher','graduate',
    'contemporary-clean','sales-impact','project-portfolio','academic-research','one-page-focus'
  )),
  format TEXT NOT NULL CHECK(format IN ('pdf','docx')),
  content_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('queued','ready','failed','expired','revoked')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO exports (
  id, version_id, analysis_id, r2_key, template, format, content_hash,
  status, expires_at, revoked_at, created_at
)
SELECT
  id, version_id, analysis_id, r2_key, template, format, content_hash,
  status, expires_at, revoked_at, created_at
FROM exports_legacy;

DROP TABLE exports_legacy;
CREATE INDEX idx_exports_version ON exports(version_id);
CREATE INDEX idx_exports_analysis ON exports(analysis_id);
