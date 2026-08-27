-- Move catalog quality validation out of hot public reads.
-- Existing rows remain fail-closed until the canonical import pipeline validates and marks them.
-- Future writes automatically invalidate the marker; only a completed validated import may set it again.

ALTER TABLE career_catalog_entries
  ADD COLUMN publication_valid INTEGER NOT NULL DEFAULT 0
  CHECK (publication_valid IN (0,1));
ALTER TABLE career_catalog_entries
  ADD COLUMN publication_validated_at TEXT;
ALTER TABLE career_catalog_entries
  ADD COLUMN publication_validation_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE interview_catalog_entries
  ADD COLUMN publication_valid INTEGER NOT NULL DEFAULT 0
  CHECK (publication_valid IN (0,1));
ALTER TABLE interview_catalog_entries
  ADD COLUMN publication_validated_at TEXT;
ALTER TABLE interview_catalog_entries
  ADD COLUMN publication_validation_version INTEGER NOT NULL DEFAULT 1;

CREATE INDEX idx_career_catalog_public_title
  ON career_catalog_entries(publication_validation_version, publication_valid, status, offline_at, title);
CREATE INDEX idx_interview_catalog_public_title
  ON interview_catalog_entries(publication_validation_version, publication_valid, status, offline_at, title);
CREATE INDEX idx_career_catalog_public_group_title
  ON career_catalog_entries(publication_validation_version, publication_valid, status, offline_at, family, title, id);
CREATE INDEX idx_interview_catalog_public_group_title
  ON interview_catalog_entries(publication_validation_version, publication_valid, status, offline_at, interview_type, title, id);
CREATE INDEX idx_career_catalog_public_slug
  ON career_catalog_entries(publication_validation_version, publication_valid, status, offline_at, slug);
CREATE INDEX idx_interview_catalog_public_slug
  ON interview_catalog_entries(publication_validation_version, publication_valid, status, offline_at, slug);

CREATE TRIGGER career_catalog_entry_invalidate_publication
AFTER UPDATE OF slug,title,family,summary,content_json,region,status,reviewed_at,published_at,offline_at,replacement_slug,version
ON career_catalog_entries
BEGIN
  UPDATE career_catalog_entries
  SET publication_valid=0, publication_validated_at=NULL
  WHERE id=NEW.id;
END;

CREATE TRIGGER interview_catalog_entry_invalidate_publication
AFTER UPDATE OF slug,title,interview_type,career_tags_json,competency_tags_json,intent,structure,evidence_prompts_json,pitfalls_json,status,reviewed_at,published_at,offline_at,replacement_slug,version
ON interview_catalog_entries
BEGIN
  UPDATE interview_catalog_entries
  SET publication_valid=0, publication_validated_at=NULL
  WHERE id=NEW.id;
END;

CREATE TRIGGER career_catalog_source_insert_invalidate AFTER INSERT ON career_catalog_sources BEGIN
  UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.entry_id;
END;
CREATE TRIGGER career_catalog_source_update_invalidate AFTER UPDATE ON career_catalog_sources BEGIN
  UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id IN (OLD.entry_id, NEW.entry_id);
END;
CREATE TRIGGER career_catalog_source_delete_invalidate AFTER DELETE ON career_catalog_sources BEGIN
  UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=OLD.entry_id;
END;
CREATE TRIGGER career_catalog_review_insert_invalidate AFTER INSERT ON career_catalog_reviews BEGIN
  UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.entry_id;
END;
CREATE TRIGGER career_catalog_review_update_invalidate AFTER UPDATE ON career_catalog_reviews BEGIN
  UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id IN (OLD.entry_id, NEW.entry_id);
END;
CREATE TRIGGER career_catalog_review_delete_invalidate AFTER DELETE ON career_catalog_reviews BEGIN
  UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=OLD.entry_id;
END;

CREATE TRIGGER interview_catalog_source_insert_invalidate AFTER INSERT ON interview_catalog_sources BEGIN
  UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.entry_id;
END;
CREATE TRIGGER interview_catalog_source_update_invalidate AFTER UPDATE ON interview_catalog_sources BEGIN
  UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id IN (OLD.entry_id, NEW.entry_id);
END;
CREATE TRIGGER interview_catalog_source_delete_invalidate AFTER DELETE ON interview_catalog_sources BEGIN
  UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=OLD.entry_id;
END;
CREATE TRIGGER interview_catalog_review_insert_invalidate AFTER INSERT ON interview_catalog_reviews BEGIN
  UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.entry_id;
END;
CREATE TRIGGER interview_catalog_review_update_invalidate AFTER UPDATE ON interview_catalog_reviews BEGIN
  UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id IN (OLD.entry_id, NEW.entry_id);
END;
CREATE TRIGGER interview_catalog_review_delete_invalidate AFTER DELETE ON interview_catalog_reviews BEGIN
  UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=OLD.entry_id;
END;
