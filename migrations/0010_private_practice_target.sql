-- Additive Batch3 P1 repair: private practice references the existing owner journey target.
PRAGMA foreign_keys = ON;
ALTER TABLE private_interview_practices ADD COLUMN target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL;
CREATE INDEX idx_practice_target ON private_interview_practices(user_id, target_id);
PRAGMA foreign_key_check;
