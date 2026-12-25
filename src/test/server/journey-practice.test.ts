import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Run inside the fixture's plan, irrespective of the machine clock.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-08-06T12:00:00Z')); });
afterEach(() => { vi.useRealTimers(); });

const calls: Array<{ sql: string; values: unknown[] }> = [];
const flags = { PRIVATE_INTERVIEW_PRACTICE_ENABLED: 'false', JOURNEY_TASK_LINKS_ENABLED: 'false' };
const db = {
  prepare(sql: string) {
    const call = { sql, values: [] as unknown[] }; calls.push(call);
    return {
      bind(...values: unknown[]) { call.values = values; return this; },
      async first() {
        if (sql.includes('FROM orders o')) return { direct: 1, plan_days: 30 };
        if (sql.includes('INSERT INTO growth_rate_limits')) return { request_count: 1 };
        if (sql.includes('FROM interview_catalog_entries e')) return { id: 'question_1', version: 2, title: 'Tell me about a difficult decision', interview_type: 'behavioral' };
        return null;
      },
      async all() {
        if (sql.includes('FROM orders o')) return { results: [{
          order_id: 'resume-1', user_id: 'user_owner', assessment_id: 'assessment-1', plan: 'resume', order_status: 'fulfilled', entitlement: 'active', original_order_id: null, created_at: '2026-08-01T00:00:00.000Z',
          base_order_id: null, base_user_id: null, base_assessment_id: null, base_status: null, base_entitlement: null,
          activation_id: 'resume-1', activation_status: 'active', activated_at: '2026-08-01T00:00:00.000Z', activation_expires_at: '2026-10-30T00:00:00.000Z', activation_days: 90,
          growth_plan_id: 'plan-1', growth_status: 'active', growth_expires_at: '2026-10-30T00:00:00.000Z', growth_days: 90,
        }] };
        if (sql.includes('FROM interview_catalog_entries e')) return { results: [
          { id: 'question_1', version: 2, title: 'Tell me about a difficult decision', interview_type: 'behavioral' },
          { id: 'guide_1', version: 1, title: 'Does your answer show reflection?', interview_type: 'self-check' },
        ] };
        return { results: [] };
      },
      async run() { return { meta: { changes: 1 } }; },
    };
  },
};
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, ...flags }) }));
vi.mock('@/lib/server/session', () => ({ requireSession: async () => ({ userId: 'user_owner', email: 'owner@example.test' }) }));

import { createInterviewPractice, getInterviewPractice, listInterviewPractices, listJourneyTaskLinks, listPracticeSetup } from '@/lib/server/journey-practice';

describe('Batch3 private practice and action-link server contracts', () => {
  beforeEach(() => { calls.length = 0; flags.PRIVATE_INTERVIEW_PRACTICE_ENABLED = 'false'; flags.JOURNEY_TASK_LINKS_ENABLED = 'false'; });
  it('fails closed before auth, D1, or body work when private practice flag is absent/off', async () => {
    await expect(listInterviewPractices(new Request('https://aicareertest.work/v1/interview-practices'))).rejects.toMatchObject({ status: 404, code: 'FEATURE_DISABLED' });
    expect(calls).toHaveLength(0);
  });
  it('requires both flags and performs zero D1 access when action links are disabled', async () => {
    flags.PRIVATE_INTERVIEW_PRACTICE_ENABLED = 'true';
    await expect(listJourneyTaskLinks(new Request('https://aicareertest.work/v1/journey-task-links'))).rejects.toMatchObject({ status: 404, code: 'FEATURE_DISABLED' });
    expect(calls).toHaveLength(0);
  });
  it('returns only real questions in private-practice setup and excludes self-check guides', async () => {
    flags.PRIVATE_INTERVIEW_PRACTICE_ENABLED = 'true';
    const setup = await listPracticeSetup(new Request('https://aicareertest.work/v1/interview-practices?include=setup'));
    expect(setup.questions).toEqual([{ id: 'question_1', version: 2, title: 'Tell me about a difficult decision', interviewType: 'behavioral' }]);
    expect(JSON.stringify(setup)).not.toContain('Does your answer show reflection?');
  });

  it('creates an owner-scoped career target from the manual-role fallback before creating the practice', async () => {
    flags.PRIVATE_INTERVIEW_PRACTICE_ENABLED = 'true';
    const request = new Request('https://aicareertest.work/v1/interview-practices', {
      method: 'POST', headers: { Origin: 'https://aicareertest.work', 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json', 'Idempotency-Key': 'manual-role-1' },
      body: JSON.stringify({ catalogItemId: 'question_1', catalogItemVersion: 2, targetId: null, manualRole: 'Product Manager' }),
    });
    const result = await createInterviewPractice(request);
    const targetInsert = calls.find((call) => call.sql.includes('INSERT INTO journey_targets'));
    const practiceInsert = calls.find((call) => call.sql.includes('INSERT INTO private_interview_practices'));
    expect(targetInsert?.values.slice(1, 3)).toEqual(['user_owner', 'Product Manager']);
    expect(practiceInsert?.values[4]).toBe(targetInsert?.values[0]);
    expect(result.practice).toMatchObject({ questionTitle: 'Tell me about a difficult decision', questionType: 'behavioral', targetRoleTitle: 'Product Manager' });
  });

  it('queries every private practice detail through the authenticated owner predicate', async () => {
    flags.PRIVATE_INTERVIEW_PRACTICE_ENABLED = 'true';
    await expect(getInterviewPractice(new Request('https://aicareertest.work/v1/interview-practices/practice_foreign'), 'practice_foreign')).rejects.toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    const lookup = calls.find((call) => call.sql.includes('FROM private_interview_practices p'));
    expect(lookup?.sql).toContain('p.id=? AND p.user_id=?');
    expect(lookup?.values.slice(0, 2)).toEqual(['practice_foreign', 'user_owner']);
  });
});
