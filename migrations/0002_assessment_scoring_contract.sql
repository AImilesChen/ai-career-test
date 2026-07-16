ALTER TABLE assessments ADD COLUMN result_json TEXT;
ALTER TABLE assessments ADD COLUMN algorithm_version TEXT NOT NULL DEFAULT 'legacy-v0';
ALTER TABLE assessments ADD COLUMN data_version TEXT NOT NULL DEFAULT 'legacy-v0';

CREATE INDEX IF NOT EXISTS idx_assessments_algorithm_version ON assessments(algorithm_version);
