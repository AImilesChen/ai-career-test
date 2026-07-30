import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  userId: 'user_owner',
  body: {} as Record<string, unknown>,
  sql: [] as string[],
  targetRows: [] as Array<Record<string, unknown>>,
}));

function statement(sql: string) {
  state.sql.push(sql);
  let args: unknown[] = [];
  return {
    bind(...values: unknown[]) { args = values; return this; },
    async first<T>() {
      if (sql.includes('growth_rate_limits')) return { request_count: 1 } as T;
      if (sql.includes('FROM resume_generation_jobs_v2')) return null as T;
      if (sql.includes('FROM journey_targets')) return (state.targetRows.find((row) => row.target_id === args[1]) || null) as T;
      return null as T;
    },
    async all<T>() { return { results: [] as T[] }; },
    async run() { return { success: true, meta: { changes: 1 } }; },
  };
}
const db = { prepare: vi.fn(statement), batch: vi.fn(async (items: unknown[]) => items) };

vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, RESUME_BUILDER_V2_ENABLED: 'true' }) }));
vi.mock('@/lib/server/journey', async () => {
  const actual = await vi.importActual<typeof import('@/lib/server/journey')>('@/lib/server/journey');
  return {
    ...actual,
    journeyJson: vi.fn(async () => state.body),
    requireJourneyAccess: vi.fn(async () => ({ userId: state.userId, planDays: 90 })),
  };
});

import { createResumeProject } from '@/lib/server/journey-resume';

describe('Resume Builder v2 owner boundary', () => {
  beforeEach(() => { state.body = {}; state.sql = []; state.targetRows = []; db.prepare.mockClear(); db.batch.mockClear(); });

  it('rejects a target that is not owned by the authenticated user before inserting a project', async () => {
    state.body = { title: 'Private resume', targetCareerId: 'target_other_user' };
    await expect(createResumeProject(new Request('https://aicareertest.work/v1/resume-projects', { method: 'POST', headers: { 'Idempotency-Key': 'owner-test-key' } })))
      .rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND', status: 404 });
    expect(state.sql.some((sql) => sql.includes('FROM journey_targets') && sql.includes('user_id'))).toBe(true);
    expect(state.sql.some((sql) => sql.includes('INSERT INTO resume_projects_v2'))).toBe(false);
  });
});
