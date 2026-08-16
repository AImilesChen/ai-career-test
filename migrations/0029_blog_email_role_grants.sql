CREATE TABLE blog_role_email_grants (
  account_email TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('editor','publisher','admin')),
  status TEXT NOT NULL CHECK(status IN ('pending','activated','revoked')),
  granted_by TEXT NOT NULL REFERENCES users(id),
  granted_at TEXT NOT NULL,
  revoked_by TEXT REFERENCES users(id),
  revoked_at TEXT,
  activated_user_id TEXT REFERENCES users(id),
  activated_at TEXT,
  PRIMARY KEY(account_email, role),
  CHECK(account_email = lower(trim(account_email)))
);

CREATE INDEX idx_blog_role_email_grants_status_email
  ON blog_role_email_grants(status, account_email);
