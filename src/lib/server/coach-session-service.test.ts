import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCoachState, submitCoachSession } from './coach';

function sqlLiteral(value: unknown) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return String(value);
  return `'${String(value).replaceAll("'", "''")}'`;
}
class Statement {
  values: unknown[] = [];
  constructor(readonly file: string, readonly sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  bound() { let index = 0; return this.sql.replaceAll('?', () => sqlLiteral(this.values[index++])); }
  async first() {
    const output = execFileSync('sqlite3', ['-json', this.file, this.bound()], { encoding: 'utf8' }).trim();
    return output ? JSON.parse(output)[0] ?? null : null;
  }
  async all() {
    const output = execFileSync('sqlite3', ['-json', this.file, this.bound()], { encoding: 'utf8' }).trim();
    return { results: output ? JSON.parse(output) : [] };
  }
  async run() {
    // Cloudflare D1 reports top-level writes plus trigger side effects in meta.changes.
    // total_changes() reproduces that production behavior; changes() would hide it.
    const output = execFileSync('sqlite3', ['-json', this.file, `${this.bound()}; SELECT total_changes() AS changes;`], { encoding: 'utf8' }).trim();
    const rows = output ? JSON.parse(output) : [];
    return { meta: { changes: Number(rows.at(-1)?.changes || 0) } };
  }
}
class SqliteDb {
  constructor(readonly file: string) {}
  prepare(sql: string) { return new Statement(this.file, sql); }
  async batch(statements: Statement[]) {
    const transaction = `BEGIN IMMEDIATE; ${statements.map((statement) => statement.bound()).join('; ')}; COMMIT;`;
    execFileSync('sqlite3', [this.file, transaction], { encoding: 'utf8' });
    return [];
  }
  query(sql: string) {
    const output = execFileSync('sqlite3', ['-json', this.file, sql], { encoding: 'utf8' }).trim();
    return output ? JSON.parse(output) : [];
  }
}

let directory = '';
let db: SqliteDb;
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'coach-session-'));
  db = new SqliteDb(path.join(directory, 'test.db'));
  execFileSync('sqlite3', [db.file, `
    PRAGMA foreign_keys=ON;
    CREATE TABLE users(id TEXT PRIMARY KEY);
    CREATE TABLE assessments(id TEXT PRIMARY KEY,user_id TEXT,result_json TEXT);
    CREATE TABLE orders(id TEXT PRIMARY KEY,user_id TEXT,assessment_id TEXT,plan TEXT,status TEXT,entitlement TEXT,created_at TEXT,fulfilled_at TEXT);
    CREATE TABLE coach_ledgers(assessment_id TEXT,user_id TEXT,used_count INTEGER DEFAULT 0,reserved_count INTEGER DEFAULT 0,status TEXT DEFAULT 'active',updated_at TEXT,PRIMARY KEY(assessment_id,user_id),CHECK(used_count+reserved_count<=5));
    CREATE TABLE coach_questions(
      id TEXT PRIMARY KEY,assessment_id TEXT,user_id TEXT,order_id TEXT,idempotency_key TEXT,question_hash TEXT,intent_code TEXT,status TEXT,answer TEXT,
      created_at TEXT,updated_at TEXT,answered_at TEXT,expires_at TEXT,
      session_state TEXT,clarification_prompt TEXT,clarification_used INTEGER DEFAULT 0,follow_up_used INTEGER DEFAULT 0,follow_up_answer TEXT,consumed_at TEXT,
      UNIQUE(assessment_id,idempotency_key,question_hash)
    );
    CREATE TABLE coach_session_actions(id TEXT PRIMARY KEY,user_id TEXT,assessment_id TEXT,order_id TEXT,idempotency_key TEXT,action TEXT,payload_hash TEXT,session_id TEXT,status TEXT,response_json TEXT,created_at TEXT,updated_at TEXT,expires_at TEXT,UNIQUE(user_id,assessment_id,idempotency_key));
    CREATE UNIQUE INDEX idx_coach_one_clarifying ON coach_questions(user_id,assessment_id) WHERE status='reserved' AND session_state='clarifying';
    CREATE TRIGGER coach_p2_reserve_after_insert AFTER INSERT ON coach_questions WHEN NEW.session_state='generating' BEGIN
      INSERT OR IGNORE INTO coach_ledgers VALUES(NEW.assessment_id,NEW.user_id,0,0,'active',NEW.updated_at);
      UPDATE coach_ledgers SET status='active',used_count=0,reserved_count=0,updated_at=NEW.updated_at WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='frozen' AND EXISTS (SELECT 1 FROM orders WHERE user_id=NEW.user_id AND assessment_id=NEW.assessment_id AND plan='report' AND status='fulfilled' AND entitlement='active');
      UPDATE coach_ledgers SET reserved_count=reserved_count+1,updated_at=NEW.updated_at WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='active' AND used_count+reserved_count<5;
      SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_quota_exhausted') END;
    END;
    CREATE TRIGGER coach_p2_reserve_after_update AFTER UPDATE OF session_state ON coach_questions WHEN NEW.session_state='generating' AND NEW.status='processing' AND OLD.session_state IN ('clarifying','failed') BEGIN
      INSERT OR IGNORE INTO coach_ledgers VALUES(NEW.assessment_id,NEW.user_id,0,0,'active',NEW.updated_at);
      UPDATE coach_ledgers SET status='active',used_count=0,reserved_count=0,updated_at=NEW.updated_at WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='frozen' AND EXISTS (SELECT 1 FROM orders WHERE user_id=NEW.user_id AND assessment_id=NEW.assessment_id AND plan='report' AND status='fulfilled' AND entitlement='active');
      UPDATE coach_ledgers SET reserved_count=reserved_count+1,updated_at=NEW.updated_at WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='active' AND used_count+reserved_count<5;
      SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_quota_exhausted') END;
    END;
    CREATE TRIGGER coach_p2_consume_after_answer AFTER UPDATE OF session_state ON coach_questions WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state='follow_up_available' AND NEW.status='answered' BEGIN
      UPDATE coach_ledgers SET used_count=used_count+1,reserved_count=reserved_count-1,updated_at=NEW.updated_at WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='active' AND reserved_count>0 AND used_count<5;
      SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_ledger_inconsistent') END;
    END;
    CREATE TRIGGER coach_p2_release_reservation AFTER UPDATE OF session_state ON coach_questions WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state IN ('failed','revoked') BEGIN
      UPDATE coach_ledgers SET reserved_count=reserved_count-1,updated_at=NEW.updated_at WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND reserved_count>0;
    END;
    INSERT INTO users VALUES('user-1');
    INSERT INTO assessments VALUES('assessment-1','user-1','{"totals":{"interests":80,"skills":65},"careerMatches":[{"title":"Data Analyst"}]}');
    INSERT INTO orders VALUES('order-1','user-1','assessment-1','report','fulfilled','active','2026-08-01T00:00:00Z','2026-08-01T00:00:01Z');
  `], { encoding: 'utf8' });
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

const submit = (input: Partial<Parameters<typeof submitCoachSession>[0]> = {}, provider = vi.fn().mockResolvedValue('Structured guidance.')) =>
  submitCoachSession({
    action: 'start', userId: 'user-1', assessmentId: 'assessment-1', message: 'Which skills should I learn first?', idempotencyKey: 'key-1', ...input,
  }, db as never, provider);

describe('structured Coach session service', () => {
  it('consumes one session only after structured guidance succeeds', async () => {
    const result = await submit();
    expect(result).toMatchObject({ ok: true, session: { state: 'follow_up_available', guidance: 'Structured guidance.' } });
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
  });

  it('does not consume quota when the provider fails', async () => {
    const provider = vi.fn().mockRejectedValue(new Error('coach_provider_unavailable'));
    await expect(submit({}, provider)).resolves.toMatchObject({ ok: false, code: 'COACH_PROVIDER_UNAVAILABLE' });
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 0, reserved_count: 0 }]);
  });

  it('asks at most one clarification before consuming the session', async () => {
    const first = await submit({ message: 'I feel stuck and need some direction.' });
    expect(first).toMatchObject({ ok: true, session: { state: 'clarifying' } });
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([]);
    const sessionId = first.ok ? first.session.id : '';
    const second = await submit({ action: 'clarify', sessionId, message: 'I want to learn skills for data analysis.', idempotencyKey: 'key-2' });
    expect(second).toMatchObject({ ok: true, session: { state: 'follow_up_available', clarificationUsed: true } });
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
  });

  it('converges concurrent unclear openings on one clarifying session', async () => {
    const [first, second] = await Promise.all([
      submit({ message: 'I feel stuck and need some direction.', idempotencyKey: 'unclear-1' }),
      submit({ message: 'I am unsure and need some guidance.', idempotencyKey: 'unclear-2' }),
    ]);
    expect(first).toMatchObject({ ok: true, session: { state: 'clarifying' } });
    expect(second).toMatchObject({ ok: true, session: { state: 'clarifying' } });
    expect(db.query("SELECT COUNT(*) AS count FROM coach_questions WHERE session_state='clarifying'")).toEqual([{ count: 1 }]);
    expect(first.ok && second.ok && first.session.id).toBe(first.ok && second.ok ? second.session.id : '');
  });

  it('allows one follow-up in the same session without a second debit', async () => {
    const first = await submit();
    const sessionId = first.ok ? first.session.id : '';
    const followUp = await submit({ action: 'follow_up', sessionId, message: 'What project should I build?', idempotencyKey: 'key-2' });
    expect(followUp).toMatchObject({ ok: true, session: { state: 'completed', followUpUsed: true, followUpAnswer: 'Structured guidance.' } });
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
    await expect(submit({ action: 'follow_up', sessionId, message: 'Can I ask again?', idempotencyKey: 'key-3' }))
      .resolves.toMatchObject({ ok: false, code: 'FOLLOW_UP_ALREADY_USED' });
  });

  it('inherits the original session intent for a natural contextual follow-up', async () => {
    const first = await submit({ message: 'How should I prepare for an interview?' });
    const sessionId = first.ok ? first.session.id : '';
    const provider = vi.fn().mockResolvedValue('Here is a concrete example.');

    const followUp = await submit({ action: 'follow_up', sessionId, message: 'Can you give me an example?', idempotencyKey: 'key-2' }, provider);

    expect(followUp).toMatchObject({ ok: true, session: { state: 'completed', followUpUsed: true } });
    expect(provider).toHaveBeenCalledWith(expect.objectContaining({
      intent_code: 'interview_preparation',
      session_stage: 'follow_up',
      prior_intent_code: 'interview_preparation',
      follow_up_target: 'example',
    }));
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
  });

  it('keeps the persisted session intent when a follow-up mentions a narrower topic', async () => {
    const first = await submit({ message: 'How should I prepare for an interview?' });
    const sessionId = first.ok ? first.session.id : '';
    const provider = vi.fn().mockResolvedValue('Practice one structured answer.');

    const result = await submit({ action: 'follow_up', sessionId, message: 'Which skills should I practice first?', idempotencyKey: 'key-2' }, provider);

    expect(result.ok).toBe(true);
    expect(provider).toHaveBeenCalledWith(expect.objectContaining({
      intent_code: 'interview_preparation',
      prior_intent_code: 'interview_preparation',
      follow_up_target: 'skills',
    }));
  });

  it('retries a transient provider failure with the same idempotency key without consuming the follow-up', async () => {
    const first = await submit();
    const sessionId = first.ok ? first.session.id : '';
    const provider = vi.fn()
      .mockRejectedValueOnce(new Error('coach_provider_unavailable'))
      .mockResolvedValueOnce('Recovered follow-up guidance.');
    const request = { action: 'follow_up' as const, sessionId, message: 'Can you give me an example?', idempotencyKey: 'key-2' };

    await expect(submit(request, provider)).resolves.toMatchObject({ ok: false, code: 'COACH_PROVIDER_UNAVAILABLE' });
    expect(db.query(`SELECT session_state,follow_up_used FROM coach_questions WHERE id='${sessionId}'`)).toEqual([{ session_state: 'follow_up_available', follow_up_used: 0 }]);
    await expect(submit(request, provider)).resolves.toMatchObject({ ok: true, session: { state: 'completed', followUpUsed: true } });
    expect(provider).toHaveBeenCalledTimes(2);
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
  });

  it('releases a stale follow-up claim for a durable retry without another debit', async () => {
    const first = await submit();
    const sessionId = first.ok ? first.session.id : '';
    db.query(`UPDATE coach_questions SET session_state='generating',follow_up_used=1,updated_at='2026-01-01T00:00:00Z' WHERE id='${sessionId}'`);
    const state = await getCoachState('user-1', 'assessment-1', db as never);
    expect(state.sessions[0]).toMatchObject({ id: sessionId, state: 'follow_up_available', followUpUsed: false });
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
  });

  it('replays a successful action and rejects the same key with a different payload', async () => {
    const provider = vi.fn().mockResolvedValue('Structured guidance.');
    const first = await submit({}, provider);
    const replay = await submit({}, provider);
    expect(replay).toMatchObject({ ok: true, duplicate: true, session: { id: first.ok ? first.session.id : '' } });
    expect(provider).toHaveBeenCalledOnce();
    await expect(submit({ message: 'What interview skills should I learn?' }, provider))
      .resolves.toMatchObject({ ok: false, code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('does not replay a cached successful action after its order is revoked', async () => {
    await expect(submit()).resolves.toMatchObject({ ok: true });
    db.query("UPDATE orders SET status='refunded',entitlement='revoked' WHERE id='order-1'; UPDATE coach_questions SET status='cancelled',session_state='revoked',answer=NULL WHERE order_id='order-1';");
    await expect(submit()).resolves.toMatchObject({ ok: false, code: 'ENTITLEMENT_REQUIRED' });
  });

  it('replays against the original active order when a newer order also exists', async () => {
    const first = await submit();
    db.query("INSERT INTO orders VALUES('order-2','user-1','assessment-1','report','fulfilled','active','2026-08-02T00:00:00Z','2026-08-02T00:00:01Z');");
    const replay = await submit();
    expect(replay).toMatchObject({ ok: true, duplicate: true, session: { id: first.ok ? first.session.id : '' } });
  });

  it('keeps a failed action key bound to its original payload', async () => {
    const unavailable = vi.fn().mockRejectedValue(new Error('coach_provider_unavailable'));
    await expect(submit({}, unavailable)).resolves.toMatchObject({ ok: false, code: 'COACH_PROVIDER_UNAVAILABLE' });
    await expect(submit({ message: 'What interview skills should I learn?' }))
      .resolves.toMatchObject({ ok: false, code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('rejects a concurrent duplicate while its action is processing', async () => {
    let resolveProvider!: (value: string) => void;
    const provider = vi.fn(() => new Promise<string>((resolve) => { resolveProvider = resolve; }));
    const first = submit({}, provider);
    await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
    await expect(submit({}, provider)).resolves.toMatchObject({ ok: false, code: 'IDEMPOTENCY_IN_PROGRESS' });
    resolveProvider('Structured guidance.');
    await expect(first).resolves.toMatchObject({ ok: true });
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
  });

  it('rolls guidance back when the atomic ledger transition cannot complete', async () => {
    const provider = vi.fn(async () => {
      db.query("UPDATE coach_ledgers SET status='frozen'");
      return 'Must not persist.';
    });
    await expect(submit({}, provider)).resolves.toMatchObject({ ok: false, code: 'COACH_LEDGER_INCONSISTENT' });
    expect(db.query('SELECT status,answer FROM coach_questions')).toEqual([{ status: 'failed', answer: null }]);
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 0, reserved_count: 0 }]);
  });

  it('recovers a stale legacy processing reservation before starting new work', async () => {
    db.query(`INSERT INTO coach_ledgers VALUES('assessment-1','user-1',0,0,'active','2026-01-01T00:00:00Z');
      INSERT INTO coach_questions(id,assessment_id,user_id,order_id,idempotency_key,question_hash,intent_code,status,created_at,updated_at,expires_at,session_state)
      VALUES('legacy-processing','assessment-1','user-1','order-1','legacy-key','legacy-hash','skill_development','processing','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','2099-01-01T00:00:00Z','generating');`);
    await getCoachState('user-1', 'assessment-1', db as never);
    await expect(submit()).resolves.toMatchObject({ ok: true });
    expect(db.query("SELECT status,session_state FROM coach_questions WHERE id='legacy-processing'")).toEqual([{ status: 'failed', session_state: 'failed' }]);
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
  });

  it('reads a P1 worker completion after migration without consuming quota twice', async () => {
    db.query(`INSERT INTO coach_ledgers VALUES('assessment-1','user-1',1,0,'active','2026-01-01T00:00:00Z');
      INSERT INTO coach_questions(id,assessment_id,user_id,order_id,idempotency_key,question_hash,intent_code,status,answer,created_at,updated_at,answered_at,expires_at,session_state,follow_up_used)
      VALUES('rolling-p1','assessment-1','user-1','order-1','legacy-key','legacy-hash','skill_development','answered','P1 guidance','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','2026-01-01T00:00:01Z','2099-01-01T00:00:00Z',NULL,0);
      UPDATE coach_questions SET session_state='generating' WHERE id='rolling-p1';`);
    const state = await getCoachState('user-1', 'assessment-1', db as never);
    expect(state).toMatchObject({ quota: { used: 1, reserved: 0 }, sessions: [{ id: 'rolling-p1', state: 'follow_up_available', guidance: 'P1 guidance' }] });
    expect(db.query("SELECT session_state FROM coach_questions WHERE id='rolling-p1'")).toEqual([{ session_state: 'generating' }]);
    expect(db.query('SELECT used_count,reserved_count FROM coach_ledgers')).toEqual([{ used_count: 1, reserved_count: 0 }]);
  });

  it('reactivates a frozen zeroed ledger when a later report order becomes active', async () => {
    db.query("INSERT INTO coach_ledgers VALUES('assessment-1','user-1',0,0,'frozen','2026-01-01T00:00:00Z'); DELETE FROM orders; INSERT INTO orders VALUES('order-2','user-1','assessment-1','report','fulfilled','active','2026-08-02T00:00:00Z','2026-08-02T00:00:01Z');");
    await expect(submit()).resolves.toMatchObject({ ok: true });
    expect(db.query('SELECT status,used_count,reserved_count FROM coach_ledgers')).toEqual([{ status: 'active', used_count: 1, reserved_count: 0 }]);
  });

  it('restores durable session history using the new contract', async () => {
    await submit();
    const state = await getCoachState('user-1', 'assessment-1', db as never);
    expect(state).toMatchObject({ access: 'active', quota: { used: 1, reserved: 0, limit: 5 } });
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0]).toMatchObject({ state: 'follow_up_available', guidance: 'Structured guidance.' });
  });
});
