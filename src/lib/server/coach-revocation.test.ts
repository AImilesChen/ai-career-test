import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { revokeCoachForOrder } from './coach-revocation';

function literal(value: unknown) { return value == null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`; }
class Statement {
  values: unknown[] = [];
  constructor(readonly file: string, readonly sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  bound() { let i = 0; return this.sql.replaceAll('?', () => literal(this.values[i++])); }
}
class Db {
  constructor(readonly file: string) {}
  prepare(sql: string) { return new Statement(this.file, sql); }
  async batch(statements: Statement[]) { execFileSync('sqlite3', [this.file, `BEGIN IMMEDIATE;${statements.map((s) => s.bound()).join(';')};COMMIT;`]); return []; }
  query(sql: string) { const out = execFileSync('sqlite3', ['-json', this.file, sql], { encoding: 'utf8' }).trim(); return out ? JSON.parse(out) : []; }
}

let directory = '';
afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe('order-scoped Coach revocation', () => {
  it('isolates another active report order and releases an in-flight reservation', async () => {
    directory = mkdtempSync(path.join(tmpdir(), 'coach-revoke-'));
    const db = new Db(path.join(directory, 'db.sqlite'));
    const now = new Date().toISOString();
    db.query(`
      CREATE TABLE orders(id TEXT PRIMARY KEY,user_id TEXT,assessment_id TEXT,plan TEXT,status TEXT,entitlement TEXT);
      CREATE TABLE coach_ledgers(assessment_id TEXT,user_id TEXT,used_count INTEGER,reserved_count INTEGER,status TEXT,updated_at TEXT,PRIMARY KEY(assessment_id,user_id));
      CREATE TABLE coach_questions(id TEXT PRIMARY KEY,order_id TEXT,assessment_id TEXT,user_id TEXT,status TEXT,session_state TEXT,answer TEXT,follow_up_answer TEXT,updated_at TEXT);
      CREATE TABLE coach_session_actions(id TEXT PRIMARY KEY,order_id TEXT,user_id TEXT,assessment_id TEXT,status TEXT,response_json TEXT,updated_at TEXT);
      CREATE TABLE coach_ledger_context(assessment_id TEXT,user_id TEXT,PRIMARY KEY(assessment_id,user_id));
      CREATE TRIGGER release AFTER UPDATE OF session_state ON coach_questions
        WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state='revoked'
        BEGIN
          INSERT OR REPLACE INTO coach_ledger_context VALUES(NEW.assessment_id,NEW.user_id);
          UPDATE coach_ledgers SET reserved_count=reserved_count-1 WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND reserved_count>0;
          DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
        END;
      CREATE TRIGGER block_old_ledger BEFORE UPDATE OF used_count,reserved_count ON coach_ledgers
        WHEN NOT EXISTS (SELECT 1 FROM coach_ledger_context c WHERE c.assessment_id=OLD.assessment_id AND c.user_id=OLD.user_id)
          AND ((NEW.used_count=OLD.used_count AND NEW.reserved_count=OLD.reserved_count+1) OR (NEW.reserved_count=OLD.reserved_count-1 AND NEW.used_count IN (OLD.used_count,OLD.used_count+1)))
        BEGIN SELECT RAISE(ABORT,'coach_legacy_worker_cutover'); END;
      CREATE TRIGGER block_old_answer BEFORE UPDATE OF status,answer ON coach_questions
        WHEN OLD.session_state='revoked' AND (NEW.status='answered' OR NEW.answer IS NOT NULL)
        BEGIN SELECT RAISE(ABORT,'coach_entitlement_revoked'); END;
      INSERT INTO orders VALUES('order-old','user-1','assessment-1','report','refunded','revoked');
      INSERT INTO orders VALUES('order-live','user-1','assessment-1','report','fulfilled','active');
      INSERT INTO coach_ledgers VALUES('assessment-1','user-1',1,2,'active','old');
      INSERT INTO coach_questions VALUES('q-old','order-old','assessment-1','user-1','processing','generating',NULL,NULL,'old');
      INSERT INTO coach_questions VALUES('q-old-null','order-old','assessment-1','user-1','processing',NULL,NULL,NULL,'old');
      INSERT INTO coach_questions VALUES('q-live','order-live','assessment-1','user-1','answered','follow_up_available','keep',NULL,'old');
      INSERT INTO coach_questions VALUES('q-live-working','order-live','assessment-1','user-1','processing','generating',NULL,NULL,'old');
      INSERT INTO coach_session_actions VALUES('act-old','order-old','user-1','assessment-1','succeeded','{"ok":true}','old');
      INSERT INTO coach_session_actions VALUES('act-live','order-live','user-1','assessment-1','succeeded','{"ok":true}','old');
      CREATE TRIGGER block_old_insert BEFORE INSERT ON coach_questions WHEN NEW.session_state IS NULL BEGIN SELECT RAISE(ABORT,'coach_legacy_worker_cutover'); END;
    `);
    await revokeCoachForOrder('order-old', db as never, now);
    expect(db.query('SELECT id,session_state,answer FROM coach_questions ORDER BY id')).toEqual([
      { id: 'q-live', session_state: 'follow_up_available', answer: 'keep' },
      { id: 'q-live-working', session_state: 'generating', answer: null },
      { id: 'q-old', session_state: 'revoked', answer: null },
      { id: 'q-old-null', session_state: 'revoked', answer: null },
    ]);
    expect(db.query('SELECT status,used_count,reserved_count FROM coach_ledgers')).toEqual([{ status: 'active', used_count: 1, reserved_count: 1 }]);
    expect(db.query('SELECT id,status,response_json FROM coach_session_actions ORDER BY id')).toEqual([
      { id: 'act-live', status: 'succeeded', response_json: '{"ok":true}' },
      { id: 'act-old', status: 'revoked', response_json: null },
    ]);
    expect(() => db.query("UPDATE coach_ledgers SET used_count=used_count+1,reserved_count=reserved_count-1,updated_at='later' WHERE assessment_id='assessment-1' AND user_id='user-1' AND reserved_count>0")).toThrow(/coach_legacy_worker_cutover/);
    expect(() => db.query("UPDATE coach_ledgers SET reserved_count=MAX(0,reserved_count-1),updated_at='later' WHERE assessment_id='assessment-1' AND user_id='user-1'")).toThrow(/coach_legacy_worker_cutover/);
    expect(() => db.query("INSERT INTO coach_questions VALUES('late-old','order-old','assessment-1','user-1','processing',NULL,NULL,NULL,'later')")).toThrow(/coach_legacy_worker_cutover/);
    expect(() => db.query("UPDATE coach_questions SET status='answered',answer='must not return' WHERE id='q-old'")).toThrow(/coach_entitlement_revoked/);

    db.query("UPDATE orders SET status='refunded',entitlement='revoked' WHERE id='order-live'");
    await revokeCoachForOrder('order-live', db as never, new Date().toISOString());
    expect(db.query('SELECT status,used_count,reserved_count FROM coach_ledgers')).toEqual([{ status: 'frozen', used_count: 0, reserved_count: 0 }]);
  });
});
