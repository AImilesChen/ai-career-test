PRAGMA foreign_keys = ON;

CREATE TABLE blog_publisher_tokens (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL CHECK(length(trim(label)) BETWEEN 1 AND 80),
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash) = 64),
  status TEXT NOT NULL CHECK(status IN ('active','revoked')),
  scopes_json TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_by TEXT REFERENCES users(id),
  revoked_at TEXT,
  rotated_from_id TEXT REFERENCES blog_publisher_tokens(id)
);

CREATE INDEX idx_blog_publisher_tokens_status_expiry
  ON blog_publisher_tokens(status, expires_at);
CREATE UNIQUE INDEX idx_blog_publisher_tokens_single_rotation
  ON blog_publisher_tokens(rotated_from_id)
  WHERE rotated_from_id IS NOT NULL;

CREATE TABLE blog_publisher_operation_guards (
  id TEXT PRIMARY KEY,
  ok INTEGER NOT NULL CHECK(ok = 1)
);

CREATE TABLE blog_publisher_post_owners (
  token_id TEXT NOT NULL REFERENCES blog_publisher_tokens(id),
  post_id TEXT NOT NULL REFERENCES blog_posts(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(token_id, post_id),
  UNIQUE(post_id)
);

CREATE TABLE blog_publisher_rate_limits (
  token_id TEXT NOT NULL REFERENCES blog_publisher_tokens(id),
  window_start TEXT NOT NULL,
  request_count INTEGER NOT NULL CHECK(request_count > 0),
  PRIMARY KEY(token_id, window_start)
);
