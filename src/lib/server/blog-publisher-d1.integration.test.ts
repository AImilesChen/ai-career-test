import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let db: DatabaseSync;
function transaction(statements: Array<() => void>) {
  db.exec('BEGIN IMMEDIATE');
  try { for (const statement of statements) statement(); db.exec('COMMIT'); }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}

describe('Publisher D1 atomic constraints', () => {
  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE blog_posts(id TEXT PRIMARY KEY, version INTEGER NOT NULL, status TEXT NOT NULL);');
    db.exec(readFileSync('migrations/0030_blog_publisher_tokens.sql', 'utf8'));
    db.exec(`
      CREATE TABLE blog_idempotency_keys(actor_user_id TEXT, endpoint TEXT, resource_id TEXT, idempotency_key TEXT, request_hash TEXT, state TEXT, response_status INTEGER, response_body_json TEXT, created_at TEXT, updated_at TEXT, PRIMARY KEY(actor_user_id,endpoint,resource_id,idempotency_key));
      CREATE TABLE publisher_test_revisions(id TEXT PRIMARY KEY, post_id TEXT);
      CREATE TABLE publisher_test_audits(id TEXT PRIMARY KEY, action TEXT);
      CREATE TABLE publisher_test_domain(id TEXT PRIMARY KEY);
    `);
    db.prepare('INSERT INTO users(id) VALUES(?)').run('admin-1');
    db.prepare('INSERT INTO blog_posts(id,version,status) VALUES(?,?,?)').run('post-1', 2, 'draft');
  });
  afterEach(() => db.close());

  it('rolls back revision, update, and audit when the CAS guard fails', () => {
    expect(() => transaction([
      () => db.prepare("INSERT INTO blog_publisher_operation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM blog_posts WHERE id=? AND version=?) THEN 1 ELSE 0 END").run('guard-1', 'post-1', 1),
      () => db.prepare('INSERT INTO publisher_test_revisions(id,post_id) VALUES(?,?)').run('rev-1', 'post-1'),
      () => db.prepare('UPDATE blog_posts SET version=version+1 WHERE id=? AND version=?').run('post-1', 1),
      () => db.prepare('INSERT INTO publisher_test_audits(id,action) VALUES(?,?)').run('audit-1', 'edit'),
    ])).toThrow();
    expect(db.prepare('SELECT version FROM blog_posts WHERE id=?').get('post-1')).toEqual({ version: 2 });
    expect(db.prepare('SELECT count(*) AS count FROM publisher_test_revisions').get()).toEqual({ count: 0 });
    expect(db.prepare('SELECT count(*) AS count FROM publisher_test_audits').get()).toEqual({ count: 0 });
  });

  it('commits one domain mutation when two attempts reuse the same idempotency identity', () => {
    const attempt = (domainId: string) => transaction([
      () => db.prepare('INSERT INTO publisher_test_domain(id) VALUES(?)').run(domainId),
      () => db.prepare("INSERT INTO blog_idempotency_keys(actor_user_id,endpoint,resource_id,idempotency_key,request_hash,state,response_status,response_body_json,created_at,updated_at) VALUES(?,?,?,?,?,'completed',?,?,?,?)")
        .run('publisher-token:tok-old', '/v1/blog/publisher/posts', '', 'same-key', 'same-hash', 201, '{"id":"post-1"}', 'now', 'now'),
    ]);
    attempt('domain-1');
    expect(() => attempt('domain-2')).toThrow();
    expect(db.prepare('SELECT id FROM publisher_test_domain ORDER BY id').all()).toEqual([{ id: 'domain-1' }]);
  });

  it('atomically transfers ownership to the replacement token and blocks rotation after revoke wins', () => {
    db.prepare("INSERT INTO blog_publisher_tokens(id,label,token_prefix,token_hash,status,scopes_json,created_by,created_at,expires_at) VALUES(?,?,?,?, 'active','[]',?,?,?)")
      .run('tok-old', '圆圆', 'aict_pub_old', 'a'.repeat(64), 'admin-1', 'now', 'later');
    db.prepare('INSERT INTO blog_publisher_post_owners(token_id,post_id,created_at) VALUES(?,?,?)').run('tok-old', 'post-1', 'now');
    transaction([
      () => db.prepare("INSERT INTO blog_publisher_operation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM blog_publisher_tokens WHERE id=? AND status='active') THEN 1 ELSE 0 END").run('guard-rotate', 'tok-old'),
      () => db.prepare("UPDATE blog_publisher_tokens SET status='revoked' WHERE id=? AND status='active'").run('tok-old'),
      () => db.prepare("INSERT INTO blog_publisher_tokens(id,label,token_prefix,token_hash,status,scopes_json,created_by,created_at,expires_at,rotated_from_id) VALUES(?,?,?,?, 'active','[]',?,?,?,?)")
        .run('tok-new', '圆圆', 'aict_pub_new', 'b'.repeat(64), 'admin-1', 'now', 'later', 'tok-old'),
      () => db.prepare('UPDATE blog_publisher_post_owners SET token_id=? WHERE token_id=?').run('tok-new', 'tok-old'),
      () => db.prepare('DELETE FROM blog_publisher_operation_guards WHERE id=?').run('guard-rotate'),
    ]);
    expect(db.prepare('SELECT token_id FROM blog_publisher_post_owners WHERE post_id=?').get('post-1')).toEqual({ token_id: 'tok-new' });

    db.prepare("UPDATE blog_publisher_tokens SET status='revoked' WHERE id='tok-new'").run();
    expect(() => transaction([
      () => db.prepare("INSERT INTO blog_publisher_operation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM blog_publisher_tokens WHERE id=? AND status='active') THEN 1 ELSE 0 END").run('guard-late', 'tok-new'),
      () => db.prepare("INSERT INTO blog_publisher_tokens(id,label,token_prefix,token_hash,status,scopes_json,created_by,created_at,expires_at,rotated_from_id) VALUES(?,?,?,?, 'active','[]',?,?,?,?)")
        .run('tok-late', '圆圆', 'aict_pub_late', 'c'.repeat(64), 'admin-1', 'now', 'later', 'tok-new'),
    ])).toThrow();
    expect(db.prepare("SELECT count(*) AS count FROM blog_publisher_tokens WHERE id='tok-late'").get()).toEqual({ count: 0 });
  });
});
