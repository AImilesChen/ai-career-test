-- Every successful change snapshots the prior draft in the same transaction.
-- Keep up to ten previous copies, expiring with their original retention dates.
CREATE TABLE builder_history (
  draft_id TEXT NOT NULL REFERENCES builder_drafts(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  body TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  delete_at TEXT NOT NULL,
  PRIMARY KEY(draft_id,version)
);
CREATE INDEX builder_history_expiry ON builder_history(delete_at);
CREATE TRIGGER builder_snapshot BEFORE UPDATE OF body ON builder_drafts
WHEN OLD.body <> NEW.body BEGIN
  INSERT INTO builder_history(draft_id,version,body,saved_at,delete_at)
    VALUES(OLD.id,OLD.version,OLD.body,OLD.updated_at,OLD.delete_at);
  DELETE FROM builder_history WHERE draft_id=OLD.id AND version NOT IN
    (SELECT version FROM builder_history WHERE draft_id=OLD.id ORDER BY version DESC LIMIT 10);
END;
