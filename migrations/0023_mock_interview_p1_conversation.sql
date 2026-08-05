PRAGMA foreign_keys=ON;

ALTER TABLE mock_interview_questions ADD COLUMN question_kind TEXT NOT NULL DEFAULT 'planned'
  CHECK(question_kind IN ('opening','planned','adaptive_follow_up'));
ALTER TABLE mock_interview_questions ADD COLUMN parent_question_id TEXT REFERENCES mock_interview_questions(id) ON DELETE SET NULL;

ALTER TABLE mock_interview_feedback ADD COLUMN summary_text TEXT;
ALTER TABLE mock_interview_feedback ADD COLUMN strengths_json TEXT;
ALTER TABLE mock_interview_feedback ADD COLUMN improvements_json TEXT;

UPDATE mock_interview_questions
SET question_kind=CASE WHEN position=0 THEN 'opening' ELSE 'planned' END;

CREATE INDEX IF NOT EXISTS idx_mock_question_parent ON mock_interview_questions(parent_question_id);
PRAGMA foreign_key_check;
