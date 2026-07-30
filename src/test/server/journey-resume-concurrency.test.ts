// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const at = '2026-07-30T20:00:00.000Z';

function migratedDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  for (const file of readdirSync(`${process.cwd()}/migrations`).filter((name) => /^00(?:0[1-9]|1[0-2]).*\.sql$/.test(name)).sort()) {
    db.exec(readFileSync(`${process.cwd()}/migrations/${file}`, 'utf8'));
  }
  db.prepare('INSERT INTO users (id,provider,provider_id,email,created_at,updated_at) VALUES (?,?,?,?,?,?)')
    .run('user', 'test', 'provider-user', 'user@example.com', 1, 1);
  return db;
}

function project(db: DatabaseSync, version: number): void {
  db.prepare(`INSERT INTO resume_projects_v2
    (id,user_id,title,status,version,created_at,updated_at,delete_at,draft_write_token) VALUES (?,?,?,?,?,?,?,?,NULL)`)
    .run('project', 'user', 'Resume', 'draft', version, at, at, '2099-01-01T00:00:00.000Z');
}

function claim(db: DatabaseSync, key: string, operation: string, lease = 'lease'): void {
  db.prepare(`INSERT INTO resume_idempotency_v2
    (user_id,idempotency_key,operation,request_hash,status,lease_token,response_json,created_at,updated_at)
    VALUES (?,?,?,'hash','pending',?,NULL,?,?)`).run('user', key, operation, lease, at, at);
}

function fence(db: DatabaseSync, key: string, lease = 'lease'): void {
  db.prepare(`INSERT INTO resume_lease_fences
    (id,user_id,idempotency_key,request_hash,lease_token,created_at,delete_at) VALUES (?,?,?,?,?,?,?)`)
    .run(`fence-${key}`, 'user', key, 'hash', lease, at, '2099-01-01T00:00:00.000Z');
}

function rollback(db: DatabaseSync): void {
  if (db.isTransaction) db.exec('ROLLBACK');
}

describe('Resume Builder v2 D1 concurrency guards', () => {
  it('prevents a stale same-timestamp draft writer from deleting or replacing the winning draft', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE projects (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL, draft_write_token TEXT);
      CREATE TABLE evidence (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, user_id TEXT NOT NULL, fact_text TEXT NOT NULL);
      INSERT INTO projects VALUES ('project','user',1,'2026-07-30T20:00:00.000Z',NULL);
      INSERT INTO evidence VALUES ('initial','project','user','initial');
    `);
    const at = '2026-07-30T20:01:00.000Z';
    const update = db.prepare('UPDATE projects SET version=version+1,updated_at=?,draft_write_token=? WHERE id=? AND user_id=? AND version=?');
    const remove = db.prepare(`DELETE FROM evidence WHERE project_id=? AND user_id=? AND EXISTS
      (SELECT 1 FROM projects WHERE id=? AND user_id=? AND draft_write_token=?)`);
    const insert = db.prepare(`INSERT INTO evidence (id,project_id,user_id,fact_text)
      SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM projects WHERE id=? AND user_id=? AND draft_write_token=?)`);

    expect(update.run(at, 'writer-a', 'project', 'user', 1).changes).toBe(1);
    expect(remove.run('project', 'user', 'project', 'user', 'writer-a').changes).toBe(1);
    expect(insert.run('a', 'project', 'user', 'winner-a', 'project', 'user', 'writer-a').changes).toBe(1);

    expect(update.run(at, 'writer-b', 'project', 'user', 1).changes).toBe(0);
    expect(remove.run('project', 'user', 'project', 'user', 'writer-b').changes).toBe(0);
    expect(insert.run('b', 'project', 'user', 'stale-b', 'project', 'user', 'writer-b').changes).toBe(0);

    expect(db.prepare('SELECT version,draft_write_token FROM projects').get()).toEqual({ version: 2, draft_write_token: 'writer-a' });
    expect(db.prepare('SELECT id,fact_text FROM evidence').all()).toEqual([{ id: 'a', fact_text: 'winner-a' }]);
    db.close();
  });

  it('prevents an expired worker from releasing a claim after a lease takeover', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE claims (
      user_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, operation TEXT NOT NULL, request_hash TEXT NOT NULL,
      status TEXT NOT NULL, lease_token TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY(user_id,idempotency_key)
    );
    INSERT INTO claims VALUES ('user','key-12345','draft:project','hash','pending','old-lease','2026-07-30T19:00:00.000Z');`);
    const takeover = db.prepare(`UPDATE claims SET lease_token=?,updated_at=? WHERE user_id=? AND idempotency_key=?
      AND operation=? AND request_hash=? AND status='pending' AND lease_token=? AND updated_at=?`);
    expect(takeover.run('new-lease', '2026-07-30T20:00:00.000Z', 'user', 'key-12345', 'draft:project', 'hash', 'old-lease', '2026-07-30T19:00:00.000Z').changes).toBe(1);
    const release = db.prepare("DELETE FROM claims WHERE user_id=? AND idempotency_key=? AND request_hash=? AND lease_token=? AND status='pending'");
    expect(release.run('user', 'key-12345', 'hash', 'old-lease').changes).toBe(0);
    expect(db.prepare('SELECT lease_token,status FROM claims').get()).toEqual({ lease_token: 'new-lease', status: 'pending' });
    db.close();
  });

  it('aborts all domain effects when an expired worker presents its old lease', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE claims (user_id TEXT, idempotency_key TEXT, request_hash TEXT, status TEXT, lease_token TEXT);
      CREATE TABLE fences (id TEXT PRIMARY KEY, user_id TEXT, idempotency_key TEXT, request_hash TEXT, lease_token TEXT);
      CREATE TABLE effects (id TEXT PRIMARY KEY);
      CREATE TRIGGER require_lease BEFORE INSERT ON fences WHEN NOT EXISTS (
        SELECT 1 FROM claims i WHERE i.user_id=NEW.user_id AND i.idempotency_key=NEW.idempotency_key
          AND i.request_hash=NEW.request_hash AND i.status='pending' AND i.lease_token=NEW.lease_token
      ) BEGIN SELECT RAISE(ABORT, 'resume_lease_lost'); END;
      INSERT INTO claims VALUES ('user','key','hash','pending','new-lease');
    `);
    expect(() => db.exec(`BEGIN;
      INSERT INTO fences VALUES ('fence','user','key','hash','old-lease');
      INSERT INTO effects VALUES ('stale-effect');
      COMMIT;`)).toThrow(/resume_lease_lost/);
    if (db.isTransaction) db.exec('ROLLBACK');
    expect(db.prepare('SELECT * FROM effects').all()).toEqual([]);
    db.close();
  });

  it('advances the aggregate revision with child decisions so a stale draft CAS cannot erase them', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE projects (id TEXT PRIMARY KEY, version INTEGER); CREATE TABLE suggestions (id TEXT PRIMARY KEY, decision TEXT, version INTEGER);
      INSERT INTO projects VALUES ('project',4); INSERT INTO suggestions VALUES ('suggestion','pending',1);`);
    db.exec('BEGIN');
    expect(db.prepare("UPDATE suggestions SET decision='accepted',version=version+1 WHERE id='suggestion' AND version=1").run().changes).toBe(1);
    expect(db.prepare("UPDATE projects SET version=version+1 WHERE id='project' AND version=4").run().changes).toBe(1);
    db.exec('COMMIT');
    expect(db.prepare("UPDATE projects SET version=version+1 WHERE id='project' AND version=4").run().changes).toBe(0);
    expect(db.prepare("SELECT decision FROM suggestions WHERE id='suggestion'").get()).toEqual({ decision: 'accepted' });
    db.close();
  });

  it('atomically allows only one version insert from the same aggregate snapshot revision', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE projects (id TEXT PRIMARY KEY, version INTEGER); CREATE TABLE versions (id TEXT PRIMARY KEY, project_id TEXT, version INTEGER, UNIQUE(project_id,version));
      INSERT INTO projects VALUES ('project',7);`);
    const projectCas = db.prepare("UPDATE projects SET version=version+1 WHERE id='project' AND version=7");
    const insert = db.prepare("INSERT INTO versions SELECT ?, 'project', 1 WHERE EXISTS (SELECT 1 FROM projects WHERE id='project' AND version=8)");
    expect(projectCas.run().changes).toBe(1);
    expect(insert.run('winner').changes).toBe(1);
    expect(projectCas.run().changes).toBe(0);
    expect(db.prepare('SELECT id FROM versions').all()).toEqual([{ id: 'winner' }]);
    db.close();
  });
});

describe('Resume Builder v2 actual 0012 migration batches', () => {
  it('commits token-fenced suggestion, version, and deletion batches', () => {
    const suggestionDb = migratedDb();
    project(suggestionDb, 4);
    suggestionDb.prepare(`INSERT INTO resume_suggestions_v2
      (id,project_id,user_id,suggestion_text,evidence_ids_json,decision,version,created_at,updated_at)
      VALUES ('suggestion','project','user','Use this','["evidence"]','pending',1,?,?)`).run(at, at);
    claim(suggestionDb, 'suggestion-key', 'suggestion-patch:suggestion');
    suggestionDb.exec('BEGIN');
    fence(suggestionDb, 'suggestion-key');
    suggestionDb.prepare("UPDATE resume_suggestions_v2 SET decision='accepted',version=2 WHERE id='suggestion' AND version=1").run();
    suggestionDb.prepare("UPDATE resume_projects_v2 SET version=5,draft_write_token='suggestion-token' WHERE id='project' AND version=4").run();
    suggestionDb.prepare("UPDATE resume_idempotency_v2 SET status='completed',response_json=?,updated_at=? WHERE idempotency_key='suggestion-key' AND lease_token='lease'")
      .run(JSON.stringify({ projectId: 'project', projectVersion: 5, commitToken: 'suggestion-token', suggestion: { version: 2 } }), at);
    suggestionDb.exec('COMMIT');
    expect(suggestionDb.prepare("SELECT decision,version FROM resume_suggestions_v2 WHERE id='suggestion'").get()).toEqual({ decision: 'accepted', version: 2 });
    suggestionDb.close();

    const versionDb = migratedDb();
    project(versionDb, 7);
    claim(versionDb, 'version-key', 'version:project');
    versionDb.exec('BEGIN');
    fence(versionDb, 'version-key');
    expect(versionDb.prepare("UPDATE resume_projects_v2 SET version=8,draft_write_token='snapshot-winner' WHERE id='project' AND version=7").run().changes).toBe(1);
    expect(versionDb.prepare(`INSERT INTO resume_versions_v2 (id,project_id,user_id,document_json,version,created_at)
      SELECT 'version-winner','project','user','{}',1,? WHERE EXISTS (SELECT 1 FROM resume_projects_v2
      WHERE id='project' AND user_id='user' AND version=8 AND draft_write_token='snapshot-winner')`).run(at).changes).toBe(1);
    expect(versionDb.prepare(`INSERT INTO journey_usage_ledger
      (id,user_id,module_code,action_code,resource_id,idempotency_key,request_hash,units,status,created_at)
      SELECT 'ledger-winner','user','resume_builder_v2','version','version-winner','version-key','hash',1,'completed',?
      WHERE EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id='project' AND version=8 AND draft_write_token='snapshot-winner')`).run(at).changes).toBe(1);
    versionDb.prepare("UPDATE resume_idempotency_v2 SET status='completed',response_json=?,updated_at=? WHERE idempotency_key='version-key' AND lease_token='lease'")
      .run(JSON.stringify({ id: 'version-winner', projectVersion: 8, commitToken: 'snapshot-winner' }), at);
    versionDb.exec('COMMIT');
    expect(versionDb.prepare('SELECT id FROM resume_versions_v2').all()).toEqual([{ id: 'version-winner' }]);
    expect(versionDb.prepare('SELECT id FROM journey_usage_ledger').all()).toEqual([{ id: 'ledger-winner' }]);
    versionDb.close();

    const deleteDb = migratedDb();
    project(deleteDb, 3);
    claim(deleteDb, 'delete-key', 'project-delete:project');
    deleteDb.exec('BEGIN');
    fence(deleteDb, 'delete-key');
    expect(deleteDb.prepare(`UPDATE resume_projects_v2 SET status='deletion_requested',delete_at=?,updated_at=?,draft_write_token='delete-token'
      WHERE id='project' AND user_id='user' AND version=3`).run(at, at).changes).toBe(1);
    deleteDb.prepare("UPDATE resume_idempotency_v2 SET status='completed',response_json=?,updated_at=? WHERE idempotency_key='delete-key' AND lease_token='lease'")
      .run(JSON.stringify({ id: 'project', deleted: true, commitToken: 'delete-token' }), at);
    deleteDb.exec('COMMIT');
    expect(deleteDb.prepare("SELECT status,draft_write_token FROM resume_projects_v2 WHERE id='project'").get()).toEqual({ status: 'deletion_requested', draft_write_token: 'delete-token' });
    deleteDb.close();
  });

  it('blocks an interleaved stale version UPDATE then INSERT with the per-snapshot token', () => {
    const db = migratedDb();
    project(db, 7);
    db.prepare("UPDATE resume_projects_v2 SET version=8,draft_write_token='other-writer' WHERE id='project' AND version=7").run();
    expect(db.prepare("UPDATE resume_projects_v2 SET version=version+1,draft_write_token='stale-writer' WHERE id='project' AND version=7").run().changes).toBe(0);
    expect(db.prepare(`INSERT INTO resume_versions_v2 (id,project_id,user_id,document_json,version,created_at)
      SELECT 'stale-version','project','user','{}',1,? WHERE EXISTS (SELECT 1 FROM resume_projects_v2
      WHERE id='project' AND user_id='user' AND version=8 AND draft_write_token='stale-writer')`).run(at).changes).toBe(0);
    expect(db.prepare(`INSERT INTO journey_usage_ledger
      (id,user_id,module_code,action_code,resource_id,idempotency_key,request_hash,units,status,created_at)
      SELECT 'stale-ledger','user','resume_builder_v2','version','stale-version','stale-key','hash',1,'completed',?
      WHERE EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id='project' AND version=8 AND draft_write_token='stale-writer')`).run(at).changes).toBe(0);
    expect(db.prepare('SELECT id FROM resume_versions_v2').all()).toEqual([]);
    expect(db.prepare('SELECT id FROM journey_usage_ledger').all()).toEqual([]);
    db.close();
  });

  it('rejects a stale confirmation ETag after draft content changes', () => {
    const db = migratedDb();
    project(db, 1);
    db.prepare(`INSERT INTO resume_evidence_items
      (id,project_id,user_id,evidence_type,fact_text,source_type,user_asserted,confirmed,created_at,version,updated_at)
      VALUES ('evidence','project','user','experience','Original fact','user_asserted',1,0,?,4,?)`).run(at, at);

    db.prepare("DELETE FROM resume_evidence_items WHERE id='evidence'").run();
    db.prepare(`INSERT INTO resume_evidence_items
      (id,project_id,user_id,evidence_type,fact_text,source_type,user_asserted,confirmed,created_at,version,updated_at)
      VALUES ('evidence','project','user','experience','Changed fact','user_asserted',1,0,?,5,?)`).run(at, at);

    expect(db.prepare("UPDATE resume_evidence_items SET confirmed=1,version=version+1 WHERE id='evidence' AND user_id='user' AND version=4 AND confirmed=0").run().changes).toBe(0);
    expect(db.prepare("SELECT fact_text,confirmed,version FROM resume_evidence_items WHERE id='evidence'").get()).toEqual({ fact_text: 'Changed fact', confirmed: 0, version: 5 });
    db.close();
  });

  it('rolls back child effects after a losing project CAS and rejects a stolen lease', () => {
    const db = migratedDb();
    project(db, 5);
    db.prepare(`INSERT INTO resume_suggestions_v2
      (id,project_id,user_id,suggestion_text,evidence_ids_json,decision,version,created_at,updated_at)
      VALUES ('suggestion','project','user','Use this','["evidence"]','pending',1,?,?)`).run(at, at);
    claim(db, 'cas-key', 'suggestion-patch:suggestion');
    expect(() => {
      db.exec('BEGIN');
      fence(db, 'cas-key');
      db.prepare("UPDATE resume_suggestions_v2 SET decision='accepted',version=2 WHERE id='suggestion' AND version=1").run();
      expect(db.prepare("UPDATE resume_projects_v2 SET version=version+1,draft_write_token='loser' WHERE id='project' AND version=4").run().changes).toBe(0);
      db.prepare("UPDATE resume_idempotency_v2 SET status='completed',response_json=?,updated_at=? WHERE idempotency_key='cas-key' AND lease_token='lease'")
        .run(JSON.stringify({ projectId: 'project', projectVersion: 5, commitToken: 'loser', suggestion: { version: 2 } }), at);
      db.exec('COMMIT');
    }).toThrow(/resume_idempotency_effect_missing/);
    rollback(db);
    expect(db.prepare("SELECT decision,version FROM resume_suggestions_v2 WHERE id='suggestion'").get()).toEqual({ decision: 'pending', version: 1 });

    db.prepare("UPDATE resume_idempotency_v2 SET lease_token='new-lease' WHERE idempotency_key='cas-key'").run();
    expect(() => {
      db.exec('BEGIN');
      fence(db, 'cas-key', 'lease');
      db.prepare("UPDATE resume_projects_v2 SET title='stale effect' WHERE id='project'").run();
      db.exec('COMMIT');
    }).toThrow(/resume_lease_lost/);
    rollback(db);
    expect(db.prepare("SELECT title FROM resume_projects_v2 WHERE id='project'").get()).toEqual({ title: 'Resume' });
    db.close();
  });
});
