import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<{ sql: string; values: unknown[] }> = [];
const flags = { PRIVATE_INTERVIEW_PRACTICE_ENABLED: 'false', JOURNEY_TASK_LINKS_ENABLED: 'false' };
const db = {
  prepare(sql: string) {
    const call = { sql, values: [] as unknown[] }; calls.push(call);
    return {
      bind(...values: unknown[]) { call.values = values; return this; },
      async first() {
        if (sql.includes('FROM growth_entitlement_activations')) return { plan_days: 30 };
        if (sql.includes('INSERT INTO growth_rate_limits')) return { request_count: 1 };
        return null;
      },
      async all() { return { results: [] }; },
      async run() { return { meta: { changes: 1 } }; },
    };
  },
};
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, ...flags }) }));
vi.mock('@/lib/server/session', () => ({ requireSession: async () => ({ userId: 'user_owner', email: 'owner@example.test' }) }));

import { getInterviewPractice, listInterviewPractices, listJourneyTaskLinks } from '@/lib/server/journey-practice';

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
  it('queries every private practice detail through the authenticated owner predicate', async () => {
    flags.PRIVATE_INTERVIEW_PRACTICE_ENABLED = 'true';
    await expect(getInterviewPractice(new Request('https://aicareertest.work/v1/interview-practices/practice_foreign'), 'practice_foreign')).rejects.toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    const lookup = calls.find((call) => call.sql.includes('FROM private_interview_practices p'));
    expect(lookup?.sql).toContain('p.id=? AND p.user_id=?');
    expect(lookup?.values.slice(0, 2)).toEqual(['practice_foreign', 'user_owner']);
  });
});
