-- Resume Direction Pack inherits the report product's five Career Coach sessions.
-- Recreate only the two reservation triggers whose frozen-ledger reactivation
-- predicate previously recognized Full Career Report orders alone.
DROP TRIGGER IF EXISTS coach_p2_reserve_after_insert;
DROP TRIGGER IF EXISTS coach_p2_reserve_after_update;

CREATE TRIGGER coach_p2_reserve_after_insert
AFTER INSERT ON coach_questions
WHEN NEW.session_state='generating'
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
  INSERT OR IGNORE INTO coach_ledgers(assessment_id,user_id,used_count,reserved_count,status,updated_at)
  VALUES(NEW.assessment_id,NEW.user_id,0,0,'active',NEW.updated_at);
  UPDATE coach_ledgers SET status='active',used_count=0,reserved_count=0,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='frozen'
      AND EXISTS (SELECT 1 FROM orders WHERE user_id=NEW.user_id AND assessment_id=NEW.assessment_id AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active');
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
      AND EXISTS (SELECT 1 FROM orders WHERE user_id=NEW.user_id AND assessment_id=NEW.assessment_id AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active');
  UPDATE coach_ledgers SET reserved_count=reserved_count+1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id
      AND status='active' AND used_count+reserved_count<5;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_quota_exhausted') END;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;