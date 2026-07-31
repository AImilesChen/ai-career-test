PRAGMA foreign_keys=ON;

ALTER TABLE mock_interview_sessions ADD COLUMN career_title TEXT NOT NULL DEFAULT '';
ALTER TABLE mock_interview_sessions ADD COLUMN completed_at TEXT;
ALTER TABLE mock_interview_answers ADD COLUMN updated_at TEXT;
ALTER TABLE mock_interview_jobs ADD COLUMN operation_code TEXT;
ALTER TABLE mock_interview_jobs ADD COLUMN response_json TEXT;
ALTER TABLE mock_interview_jobs ADD COLUMN expires_at TEXT;

ALTER TABLE negotiation_cases ADD COLUMN case_name TEXT NOT NULL DEFAULT '';
ALTER TABLE negotiation_cases ADD COLUMN level TEXT;
ALTER TABLE negotiation_offer_components ADD COLUMN updated_at TEXT;
ALTER TABLE negotiation_priorities ADD COLUMN updated_at TEXT;
ALTER TABLE negotiation_scenarios ADD COLUMN updated_at TEXT;
ALTER TABLE negotiation_scenarios ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE negotiation_scripts ADD COLUMN updated_at TEXT;
ALTER TABLE negotiation_scripts ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE negotiation_generation_jobs ADD COLUMN operation_code TEXT;
ALTER TABLE negotiation_generation_jobs ADD COLUMN response_json TEXT;
ALTER TABLE negotiation_generation_jobs ADD COLUMN expires_at TEXT;

CREATE INDEX IF NOT EXISTS idx_mock_jobs_expiry ON mock_interview_jobs(expires_at);
CREATE INDEX IF NOT EXISTS idx_negotiation_jobs_expiry ON negotiation_generation_jobs(expires_at);

-- Legacy schemas allowed duplicate answer/feedback rows. Keep the newest stable row
-- before adding uniqueness so existing installations can upgrade deterministically.
DELETE FROM mock_interview_feedback
WHERE EXISTS (
  SELECT 1 FROM mock_interview_feedback newer
  WHERE newer.answer_id=mock_interview_feedback.answer_id
    AND (newer.created_at>mock_interview_feedback.created_at
      OR (newer.created_at=mock_interview_feedback.created_at AND newer.id>mock_interview_feedback.id))
);
DELETE FROM mock_interview_answers
WHERE EXISTS (
  SELECT 1 FROM mock_interview_answers newer
  WHERE newer.user_id=mock_interview_answers.user_id
    AND newer.question_id=mock_interview_answers.question_id
    AND (newer.created_at>mock_interview_answers.created_at
      OR (newer.created_at=mock_interview_answers.created_at AND newer.id>mock_interview_answers.id))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mock_answer_once ON mock_interview_answers(user_id, question_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mock_feedback_once ON mock_interview_feedback(answer_id);
PRAGMA foreign_key_check;
