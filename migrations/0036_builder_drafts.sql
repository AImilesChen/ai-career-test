-- Separate from legacy evidence, versions, downloads and their retention rules.
CREATE TABLE builder_drafts (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, body TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
);
CREATE INDEX builder_owner ON builder_drafts(user_id,updated_at DESC);
CREATE INDEX builder_expiry ON builder_drafts(delete_at);

-- Store no prompts or generated text. Completed report edits follow the original order.
CREATE TABLE builder_edits (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 source TEXT NOT NULL, created INTEGER NOT NULL DEFAULT (unixepoch()),
 complete INTEGER NOT NULL DEFAULT 0 CHECK(complete IN (0,1))
);
CREATE INDEX builder_edit_owner ON builder_edits(user_id,source,complete);
CREATE TRIGGER builder_pro_charge AFTER UPDATE OF complete ON builder_edits
WHEN NEW.source LIKE 'pro:%' AND OLD.complete=0 AND NEW.complete=1 BEGIN
 UPDATE resume_usage_ledger SET tailoring_used=tailoring_used+1,updated_at=datetime('now')
 WHERE subject_key=NEW.source AND tailoring_used<tailor_cap AND entitlement_status='active'
 AND COALESCE(access_hold,0)=0 AND EXISTS(SELECT 1 FROM career_active WHERE ledger=NEW.source AND user_id=NEW.user_id);
 SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'builder_allowance_unavailable') END;
END;
