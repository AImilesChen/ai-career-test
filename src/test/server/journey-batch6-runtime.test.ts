import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ d1: null as unknown, sqlite: null as unknown as DatabaseSync, userId: 'user_batch6_owner' }));

type SqlArgs = Array<SQLInputValue>;
class D1Statement {
  private args: SqlArgs = [];
  constructor(private readonly database: DatabaseSync, private readonly sql: string) {}
  bind(...args: SqlArgs) { this.args = args; return this; }
  async first<T>() { return (this.database.prepare(this.sql).get(...this.args) ?? null) as T | null; }
  async all<T>() { return { results: this.database.prepare(this.sql).all(...this.args) as T[] }; }
  async run() { const result = this.database.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: Number(result.changes) } }; }
}
class D1Database {
  constructor(private readonly database: DatabaseSync) {}
  prepare(sql: string) { return new D1Statement(this.database, sql); }
  async batch(statements: D1Statement[]) {
    this.database.exec('BEGIN');
    try { const results = []; for (const statement of statements) results.push(await statement.run()); this.database.exec('COMMIT'); return results; }
    catch (error) { this.database.exec('ROLLBACK'); throw error; }
  }
}

vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: state.d1, TEXT_MOCK_INTERVIEW_ENABLED: 'true', NEGOTIATION_PLANNER_ENABLED: 'true' }) }));
vi.mock('@/lib/server/journey', async () => {
  const actual = await vi.importActual<typeof import('@/lib/server/journey')>('@/lib/server/journey');
  return {
    ...actual,
    journeyJson: vi.fn(async (request: Request) => request.json()),
    requireJourneyAccess: vi.fn(async () => ({ userId: state.userId, planDays: 90 })),
  };
});

import {
  answerMockInterview,
  advanceMockInterview,
  createMockInterview,
  createNegotiationCase,
  deleteMockInterview,
  getMockInterview,
  getNegotiationCase,
  listMockInterviews,
  regenerateNegotiationScenarios,
  transitionMockInterview,
} from '@/lib/server/journey-batch6';

function request(body: Record<string, unknown>, key: string, etag?: number) {
  return new Request('https://aicareertest.work/v1/batch6', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, ...(etag === undefined ? {} : { 'If-Match': `"${etag}"` }) },
    body: JSON.stringify(body),
  });
}

function applyMigrations(database: DatabaseSync, before?: string) {
  const directory = join(process.cwd(), 'migrations');
  for (const file of readdirSync(directory).filter((name) => name.endsWith('.sql') && (!before || name < before)).sort()) database.exec(readFileSync(join(directory, file), 'utf8'));
}
function applyMigration(database: DatabaseSync, file: string) {
  database.exec(readFileSync(join(process.cwd(), 'migrations', file), 'utf8'));
}

describe('Batch6 real SQLite service flow', () => {
  beforeEach(() => {
    state.sqlite = new DatabaseSync(':memory:');
    applyMigrations(state.sqlite);
    state.sqlite.prepare('INSERT INTO users (id,provider,provider_id,email,name,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(state.userId, 'google', 'provider_batch6', 'batch6@example.com', 'Batch Six', Date.now(), Date.now());
    state.d1 = new D1Database(state.sqlite);
  });

  it('persists an owner-scoped mock interview, supports exact retry, answer edits, and optimistic state transitions', async () => {
    const input = { career: 'Product Manager', targetId: null, interviewType: 'behavioral', difficulty: 'standard', questionCount: 5 };
    const created = await createMockInterview(request(input, 'mock-create-0001'));
    const replayed = await createMockInterview(request(input, 'mock-create-0001'));
    expect(replayed).toEqual(created);

    const session = created.session as { id: string };
    let detail = await getMockInterview(new Request('https://aicareertest.work/v1/batch6'), session.id);
    expect((detail.questions as unknown[])).toHaveLength(5);
    expect((detail.session as { status: string }).status).toBe('draft');

    await transitionMockInterview(request({ action: 'start' }, 'mock-start-0001', 1), session.id);
    detail = await getMockInterview(new Request('https://aicareertest.work/v1/batch6'), session.id);
    const questionId = ((detail.current as { question: { id: string } }).question.id);
    await expect(advanceMockInterview(request({}, 'mock-next-no-answer', 2), session.id)).rejects.toMatchObject({ code: 'VERSION_CONFLICT', status: 409 });
    expect((state.sqlite.prepare("SELECT COUNT(*) AS count FROM mock_interview_jobs WHERE idempotency_key='mock-next-no-answer'").get() as { count: number }).count).toBe(0);
    await answerMockInterview(request({ questionId, answerText: 'I led a launch. We reduced support tickets by 30% after testing two workflows.' }, 'mock-answer-0001', 2), session.id);
    await answerMockInterview(request({ questionId, answerText: 'I led the launch, tested two workflows, and reduced support tickets by 35% in six weeks.' }, 'mock-answer-0002', 3), session.id);
    expect((state.sqlite.prepare('SELECT COUNT(*) AS count FROM mock_interview_answers WHERE session_id=?').get(session.id) as { count: number }).count).toBe(1);

    const advanced = await advanceMockInterview(request({}, 'mock-next-0001', 4), session.id);
    expect(advanced).toMatchObject({ advanced: true, currentQuestion: 1, version: 5 });
    const futureQuestion = state.sqlite.prepare('SELECT id FROM mock_interview_questions WHERE session_id=? AND position=2').get(session.id) as { id: string };
    await expect(answerMockInterview(request({ questionId: futureQuestion.id, answerText: 'This must not be stored for a non-current question.' }, 'mock-answer-wrong-question', 5), session.id)).rejects.toMatchObject({ code: 'VERSION_CONFLICT', status: 409 });
    expect((state.sqlite.prepare('SELECT COUNT(*) AS count FROM mock_interview_answers WHERE session_id=?').get(session.id) as { count: number }).count).toBe(1);
    expect((state.sqlite.prepare('SELECT version FROM mock_interview_sessions WHERE id=?').get(session.id) as { version: number }).version).toBe(5);
    expect((state.sqlite.prepare("SELECT COUNT(*) AS count FROM mock_interview_jobs WHERE idempotency_key='mock-answer-wrong-question'").get() as { count: number }).count).toBe(0);
    await expect(transitionMockInterview(request({ action: 'pause' }, 'mock-pause-stale', 4), session.id)).rejects.toMatchObject({ code: 'VERSION_CONFLICT', status: 409 });
    expect((state.sqlite.prepare("SELECT status FROM mock_interview_sessions WHERE id=?").get(session.id) as { status: string }).status).toBe('active');
  });

  it('owner-scopes deletion, hides the session immediately, and cascades all private interview data on retention cleanup', async () => {
    const input = { career: 'Delete QA', targetId: null, interviewType: 'behavioral' as const, difficulty: 'standard' as const, questionCount: 5 };
    const created = await createMockInterview(request(input, 'mock-delete-create'));
    const session = created.session as { id: string };
    await transitionMockInterview(request({ action: 'start' }, 'mock-delete-start', 1), session.id);
    const detail = await getMockInterview(new Request('https://aicareertest.work/v1/batch6'), session.id);
    const questionId = (detail.current as { question: { id: string } }).question.id;
    await answerMockInterview(request({ questionId, answerText: 'I led the work and improved completion by 20%.' }, 'mock-delete-answer', 2), session.id);

    state.userId = 'user_other';
    state.sqlite.prepare('INSERT INTO users (id,provider,provider_id,email,name,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(state.userId, 'google', 'provider_other', 'other@example.com', 'Other', Date.now(), Date.now());
    await expect(deleteMockInterview(request({}, 'mock-delete-other', 3), session.id)).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND', status: 404 });

    state.userId = 'user_batch6_owner';
    await deleteMockInterview(request({}, 'mock-delete-owner', 3), session.id);
    const listed = await listMockInterviews(new Request('https://aicareertest.work/v1/batch6'));
    expect(listed.sessions as unknown[]).toHaveLength(0);

    state.sqlite.exec(`DELETE FROM mock_interview_sessions WHERE delete_at<=datetime('now','+1 day')`);
    for (const table of ['mock_interview_sessions', 'mock_interview_questions', 'mock_interview_answers', 'mock_interview_feedback', 'mock_interview_jobs', 'mock_interview_events']) {
      expect((state.sqlite.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count, table).toBe(0);
    }
  });

  it('submits one answer and advances to an adaptive follow-up atomically with exact retry', async () => {
    const input = { career: 'Product Manager', targetId: null, interviewType: 'behavioral', difficulty: 'standard', questionCount: 5 };
    const created = await createMockInterview(request(input, 'mock-p1-create'));
    const session = created.session as { id: string };
    await transitionMockInterview(request({ action: 'start' }, 'mock-p1-start', 1), session.id);
    const before = await getMockInterview(new Request('https://aicareertest.work/v1/batch6'), session.id);
    const current = before.current as { question: { id: string } };
    const body = { questionId: current.question.id, answerText: 'I coordinated the launch team and delivered the release on time.', advance: true };
    const submitted = await answerMockInterview(request(body, 'mock-p1-turn', 2), session.id);
    const replayed = await answerMockInterview(request(body, 'mock-p1-turn', 2), session.id);
    expect(replayed).toEqual(submitted);
    expect(submitted).toMatchObject({ saved: true, advanced: true, currentQuestion: 1, version: 3 });
    const after = await getMockInterview(new Request('https://aicareertest.work/v1/batch6'), session.id);
    expect((after.current as { question: { kind: string } }).question).toMatchObject({ kind: 'adaptive_follow_up' });
    expect((after.current as { question: { promptText: string } }).question.promptText).toMatch(/result|changed|measure|impact/i);
    expect((state.sqlite.prepare('SELECT COUNT(*) AS count FROM mock_interview_answers WHERE session_id=?').get(session.id) as { count: number }).count).toBe(1);
    for (let position = 1; position < 5; position += 1) {
      const detail = await getMockInterview(new Request('https://aicareertest.work/v1/batch6'), session.id);
      const question = (detail.current as { question: { id: string } }).question;
      const result = await answerMockInterview(request({ questionId: question.id, answerText: `I owned step ${position}, improved the result by ${position + 10}%, and documented the impact.`, advance: true }, `mock-p1-turn-${position}`, position + 2), session.id);
      if (position === 4) expect(result).toMatchObject({ completed: true, advanced: false });
    }
    const completed = await getMockInterview(new Request('https://aicareertest.work/v1/batch6'), session.id);
    expect((completed.session as { status: string }).status).toBe('completed');
    expect(completed.summary).toMatchObject({ totalAnswers: 5, focused: 5 });
  });

  it('stores integer money, generates three bounded scenarios, and replays regeneration without a second write', async () => {
    const input = { caseName: 'PM offer', role: 'Product Manager', level: 'Senior', location: 'Remote', currency: 'USD', payPeriod: 'annual', baseMinor: 9000000, bonusMinor: 1000000, equityNote: 'Options, valuation unknown', benefitsNote: 'Health insurance', idealMinor: 11000000, minimumMinor: 9500000, nonCompensationPriorities: 'Remote work' };
    const created = await createNegotiationCase(request(input, 'neg-create-0001'));
    const negotiationCase = created.case as { id: string };
    let detail = await getNegotiationCase(new Request('https://aicareertest.work/v1/batch6'), negotiationCase.id);
    expect(detail.scenarios).toHaveLength(3);
    expect(detail.scripts).toHaveLength(2);
    expect((detail.components as Array<{ amountMinor: number }>)[0].amountMinor).toBe(9000000);
    expect(detail.priorities).toEqual(expect.arrayContaining([
      expect.objectContaining({ rank: 1, label: 'Compensation range', idealMinor: 11000000, minimumMinor: 9500000 }),
      expect.objectContaining({ rank: 2, label: 'Remote work' }),
    ]));

    const regenerated = await regenerateNegotiationScenarios(request({}, 'neg-scenarios-0001', 1), negotiationCase.id);
    const replayed = await regenerateNegotiationScenarios(request({}, 'neg-scenarios-0001', 1), negotiationCase.id);
    expect(replayed).toEqual(regenerated);
    expect(JSON.stringify(regenerated.scenarios)).toContain('110,000.00');
    expect(JSON.stringify(regenerated.scenarios)).toContain('Remote work');
    expect((state.sqlite.prepare('SELECT version FROM negotiation_cases WHERE id=?').get(negotiationCase.id) as { version: number }).version).toBe(2);

    detail = await getNegotiationCase(new Request('https://aicareertest.work/v1/batch6'), negotiationCase.id);
    expect(detail.scenarios).toHaveLength(3);
    expect((detail.case as { version: number }).version).toBe(2);
  });

  it('upgrades legacy duplicate answers and feedback before adding unique indexes', () => {
    const database = new DatabaseSync(':memory:');
    applyMigrations(database, '0014_batch6_mock_negotiation.sql');
    database.prepare('INSERT INTO users (id,provider,provider_id,email,name,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run('user_legacy', 'google', 'provider_legacy', 'legacy@example.com', 'Legacy', 1, 1);
    database.prepare("INSERT INTO mock_interview_sessions (id,user_id,target_id,interview_type,difficulty,status,current_question,question_count,version,created_at,updated_at,delete_at) VALUES ('session_legacy','user_legacy',NULL,'behavioral','standard','active',0,5,1,'2026-01-01','2026-01-01','2027-01-01')").run();
    database.prepare("INSERT INTO mock_interview_questions (id,session_id,position,prompt_text,created_at) VALUES ('question_legacy','session_legacy',0,'Prompt','2026-01-01')").run();
    database.prepare("INSERT INTO mock_interview_answers (id,session_id,question_id,user_id,answer_text,version,created_at) VALUES ('answer_old','session_legacy','question_legacy','user_legacy','old',1,'2026-01-01'),('answer_new','session_legacy','question_legacy','user_legacy','new',2,'2026-01-02')").run();
    database.prepare("INSERT INTO mock_interview_feedback (id,answer_id,structure_code,relevance_code,specificity_code,evidence_quality_code,evidence_quote,created_at) VALUES ('feedback_old','answer_new','clear','focused','specific','evidence_present',NULL,'2026-01-01'),('feedback_new','answer_new','clear','focused','specific','evidence_present',NULL,'2026-01-02')").run();
    applyMigration(database, '0014_batch6_mock_negotiation.sql');
    expect(database.prepare('SELECT id,answer_text FROM mock_interview_answers').all()).toEqual([{ id: 'answer_new', answer_text: 'new' }]);
    expect(database.prepare('SELECT id FROM mock_interview_feedback').all()).toEqual([{ id: 'feedback_new' }]);
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
