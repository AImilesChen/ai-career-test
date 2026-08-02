-- Career Coach P2: additive structured sessions, action idempotency and atomic quota accounting.
-- RELEASE PREREQUISITE: quiesce Career Coach writes, wait for P1 provider calls to drain, and
-- verify zero recently updated processing rows before applying this migration. The cutover guards below then fail
-- closed if any legacy P1 worker unexpectedly attempts a write during the deployment window.
ALTER TABLE coach_questions ADD COLUMN session_state TEXT CHECK(session_state IN ('clarifying','generating','follow_up_available','completed','failed','revoked'));
ALTER TABLE coach_questions ADD COLUMN clarification_prompt TEXT;
ALTER TABLE coach_questions ADD COLUMN clarification_used INTEGER NOT NULL DEFAULT 0 CHECK(clarification_used IN (0,1));
ALTER TABLE coach_questions ADD COLUMN follow_up_used INTEGER NOT NULL DEFAULT 0 CHECK(follow_up_used IN (0,1));
ALTER TABLE coach_questions ADD COLUMN follow_up_answer TEXT;
ALTER TABLE coach_questions ADD COLUMN consumed_at TEXT;

-- Make shipped P1 rows readable. The release gate requires no live processing rows; any stale row
-- is recovered by P2 without a quota debit after deployment.
UPDATE coach_questions
SET session_state = CASE status
  WHEN 'reserved' THEN 'clarifying'
  WHEN 'processing' THEN 'generating'
  WHEN 'answered' THEN 'follow_up_available'
  WHEN 'cancelled' THEN 'revoked'
  ELSE 'failed'
END,
consumed_at = CASE WHEN status='answered' THEN COALESCE(answered_at,updated_at) ELSE consumed_at END
WHERE session_state IS NULL;

CREATE INDEX idx_coach_sessions_state ON coach_questions(user_id,assessment_id,session_state,expires_at);
CREATE UNIQUE INDEX idx_coach_one_clarifying ON coach_questions(user_id,assessment_id)
  WHERE status='reserved' AND session_state='clarifying';

CREATE TABLE coach_session_actions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('start','clarify','follow_up')),
  payload_hash TEXT NOT NULL,
  session_id TEXT,
  status TEXT NOT NULL CHECK(status IN ('processing','succeeded','failed','revoked')),
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  UNIQUE(user_id,assessment_id,idempotency_key)
);
CREATE INDEX idx_coach_actions_stale ON coach_session_actions(status,updated_at);
CREATE INDEX idx_coach_actions_expiry ON coach_session_actions(expires_at);

-- The marker lets the ledger distinguish P2's trigger-owned atomic debit. Legacy P1 writes fail
-- closed after the quiesced cutover instead of risking a duplicate or cross-order debit.
CREATE TABLE coach_ledger_context (
  assessment_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY(assessment_id,user_id)
);

CREATE TRIGGER coach_p2_mark_answer_context
BEFORE UPDATE OF session_state ON coach_questions
WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state='follow_up_available' AND NEW.status='answered'
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
END;

CREATE TRIGGER coach_p2_block_legacy_ledger_write
BEFORE UPDATE OF used_count,reserved_count ON coach_ledgers
WHEN NOT EXISTS (SELECT 1 FROM coach_ledger_context c WHERE c.assessment_id=OLD.assessment_id AND c.user_id=OLD.user_id)
  AND (
    (NEW.used_count=OLD.used_count AND NEW.reserved_count=OLD.reserved_count+1)
    OR (NEW.reserved_count=OLD.reserved_count-1 AND NEW.used_count IN (OLD.used_count,OLD.used_count+1))
  )
BEGIN
  SELECT RAISE(ABORT,'coach_legacy_worker_cutover');
END;

CREATE TRIGGER coach_p2_block_legacy_question_insert
BEFORE INSERT ON coach_questions
WHEN NEW.session_state IS NULL
BEGIN
  SELECT RAISE(ABORT,'coach_legacy_worker_cutover');
END;

CREATE TRIGGER coach_p2_block_revoked_answer
BEFORE UPDATE OF status,answer ON coach_questions
WHEN OLD.session_state='revoked' AND (NEW.status='answered' OR NEW.answer IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT,'coach_entitlement_revoked');
END;

-- Reserve in the same statement that creates or advances a generating session.
CREATE TRIGGER coach_p2_reserve_after_insert
AFTER INSERT ON coach_questions
WHEN NEW.session_state='generating'
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
  INSERT OR IGNORE INTO coach_ledgers(assessment_id,user_id,used_count,reserved_count,status,updated_at)
  VALUES(NEW.assessment_id,NEW.user_id,0,0,'active',NEW.updated_at);
  UPDATE coach_ledgers SET status='active',used_count=0,reserved_count=0,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='frozen'
      AND EXISTS (SELECT 1 FROM orders WHERE user_id=NEW.user_id AND assessment_id=NEW.assessment_id AND plan='report' AND status='fulfilled' AND entitlement='active');
  UPDATE coach_ledgers SET reserved_count=reserved_count+1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id
      AND status='active' AND used_count+reserved_count<5;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_quota_exhausted') END;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;

CREATE TRIGGER coach_p2_reserve_after_update
AFTER UPDATE OF session_state ON coach_questions
WHEN NEW.session_state='generating' AND NEW.status='processing' AND OLD.session_state IN ('clarifying','failed')
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
  INSERT OR IGNORE INTO coach_ledgers(assessment_id,user_id,used_count,reserved_count,status,updated_at)
  VALUES(NEW.assessment_id,NEW.user_id,0,0,'active',NEW.updated_at);
  UPDATE coach_ledgers SET status='active',used_count=0,reserved_count=0,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='frozen'
      AND EXISTS (SELECT 1 FROM orders WHERE user_id=NEW.user_id AND assessment_id=NEW.assessment_id AND plan='report' AND status='fulfilled' AND entitlement='active');
  UPDATE coach_ledgers SET reserved_count=reserved_count+1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id
      AND status='active' AND used_count+reserved_count<5;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_quota_exhausted') END;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;

-- Persisting guidance and moving reserved -> used are atomic. The entitlement predicate remains
-- on the application UPDATE, closing both the crash and refund-during-generation windows.
CREATE TRIGGER coach_p2_consume_after_answer
AFTER UPDATE OF session_state ON coach_questions
WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state='follow_up_available' AND NEW.status='answered'
BEGIN
  UPDATE coach_ledgers SET used_count=used_count+1,reserved_count=reserved_count-1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id
      AND status='active' AND reserved_count>0 AND used_count<5;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_ledger_inconsistent') END;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;

-- Provider failures, stale recovery, and order-level revocation return an unconsumed reservation.
CREATE TRIGGER coach_p2_release_reservation
AFTER UPDATE OF session_state ON coach_questions
WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state IN ('failed','revoked')
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
  UPDATE coach_ledgers SET reserved_count=reserved_count-1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND reserved_count>0;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;
