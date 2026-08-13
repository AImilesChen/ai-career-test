PRAGMA foreign_keys = ON;

CREATE TABLE blog_categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, description TEXT NOT NULL, sort_order INTEGER NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1 CHECK(active = 1));
CREATE TABLE blog_posts (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, locked_slug TEXT, excerpt TEXT NOT NULL, content_source TEXT NOT NULL,
 category_id TEXT NOT NULL REFERENCES blog_categories(id), tags_json TEXT NOT NULL DEFAULT '[]', author_name TEXT, author_bio TEXT,
 cover_image_key TEXT, cover_image_alt TEXT, seo_title TEXT COLLATE NOCASE UNIQUE, meta_description TEXT, og_title TEXT, og_description TEXT, og_image_key TEXT,
 primary_query_intent TEXT, intent_conflict_checked_at TEXT, disclaimer TEXT, sources_json TEXT NOT NULL DEFAULT '[]', related_post_ids_json TEXT NOT NULL DEFAULT '[]', related_existing_routes_json TEXT NOT NULL DEFAULT '[]',
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','in_review','scheduled','published','unpublished','archived')), working_status TEXT CHECK(working_status IN ('draft','in_review','scheduled')), version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
 published_revision_id TEXT REFERENCES blog_revisions(id), working_revision_id TEXT REFERENCES blog_revisions(id), scheduled_revision_id TEXT REFERENCES blog_revisions(id), scheduled_at TEXT, schedule_attempts INTEGER NOT NULL DEFAULT 0,
 published_at TEXT, republished_at TEXT, unpublished_at TEXT, unpublished_by TEXT REFERENCES users(id), reviewed_by TEXT REFERENCES users(id), created_by TEXT NOT NULL REFERENCES users(id), updated_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE blog_revisions (id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES blog_posts(id), parent_revision_id TEXT REFERENCES blog_revisions(id), snapshot_json TEXT NOT NULL, status TEXT NOT NULL, target_published_at TEXT, action TEXT NOT NULL, change_summary TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE blog_tags (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE);
CREATE TABLE blog_post_tags (post_id TEXT NOT NULL REFERENCES blog_posts(id), tag_id TEXT NOT NULL REFERENCES blog_tags(id), PRIMARY KEY(post_id, tag_id));
CREATE TABLE blog_media (id TEXT PRIMARY KEY, object_key TEXT NOT NULL UNIQUE CHECK(object_key GLOB 'blog/[0-9][0-9][0-9][0-9]/[0-9][0-9]/*'), mime_type TEXT NOT NULL, byte_size INTEGER NOT NULL, width INTEGER, height INTEGER, alt_text TEXT, uploaded_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE blog_role_assignments (user_id TEXT NOT NULL REFERENCES users(id), role TEXT NOT NULL CHECK(role IN ('editor','publisher','admin')), status TEXT NOT NULL CHECK(status IN ('active','revoked')), granted_by TEXT NOT NULL REFERENCES users(id), granted_at TEXT NOT NULL, revoked_by TEXT REFERENCES users(id), revoked_at TEXT, PRIMARY KEY(user_id, role));
CREATE TABLE blog_audit_log (id TEXT PRIMARY KEY, actor_user_id TEXT NOT NULL, action TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT, metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);
CREATE TABLE blog_idempotency_keys (actor_user_id TEXT NOT NULL, endpoint TEXT NOT NULL, resource_id TEXT NOT NULL DEFAULT '', key TEXT NOT NULL, request_hash TEXT NOT NULL, response_status INTEGER NOT NULL, response_json TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(actor_user_id, endpoint, resource_id, key));
CREATE INDEX blog_posts_public_idx ON blog_posts(status, published_at DESC, id DESC);
CREATE INDEX blog_revisions_post_idx ON blog_revisions(post_id, created_at DESC);
INSERT INTO blog_categories VALUES
('career-planning','Career Planning','career-planning','Direction, skills and action planning.',1,1),
('job-search','Job Search','job-search','Job research and application strategy.',2,1),
('resume','Resume','resume','Credible resume writing and ATS basics.',3,1),
('interview','Interview','interview','Interview preparation and reflection.',4,1),
('career-change','Career Change','career-change','Transferable skills and realistic transitions.',5,1),
('ai-future-of-work','AI & Future of Work','ai-future-of-work','Sourced analysis of changing work.',6,1);
