import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Run inside the fixture's plan, irrespective of the machine clock.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-08-06T12:00:00Z')); });
afterEach(() => { vi.useRealTimers(); });

const calls: Array<{ sql: string; values: unknown[] }> = [];
let allowTarget = true;
const flags = { PRIVATE_INTERVIEW_PRACTICE_ENABLED: 'true' };
const db = {
  prepare(sql: string) {
    const call = { sql, values: [] as unknown[] }; calls.push(call);
    return {
      bind(...values: unknown[]) { call.values = values; return this; },
      async first() {
        if (sql.includes('FROM orders o')) return { direct: 1, plan_days: 30 };
        if (sql.includes('INSERT INTO growth_rate_limits')) return { request_count: 1 };
        if (sql.includes('growth_idempotency_keys WHERE scope=')) return null;
        if (sql.includes('FROM journey_targets')) return allowTarget ? { target_id: 'target_owner', target_type: 'job', career_entry_id: null, role_title: 'Platform Engineer', company_name: 'Example Co', version: 2 } : null;
        if (sql.includes('FROM interview_catalog_entries')) return { id: 'interview_1', version: 1 };
        return null;
      },
      async all() {
        if (sql.includes('FROM orders o')) return { results: [{
          order_id: 'resume-1', user_id: 'user_owner', assessment_id: 'assessment-1', plan: 'resume', order_status: 'fulfilled', entitlement: 'active', original_order_id: null, created_at: '2026-08-01T00:00:00.000Z',
          base_order_id: null, base_user_id: null, base_assessment_id: null, base_status: null, base_entitlement: null,
          activation_id: 'resume-1', activation_status: 'active', activated_at: '2026-08-01T00:00:00.000Z', activation_expires_at: '2026-10-30T00:00:00.000Z', activation_days: 90,
          growth_plan_id: 'plan-1', growth_status: 'active', growth_expires_at: '2026-10-30T00:00:00.000Z', growth_days: 90,
        }] };
        if (sql.includes('FROM journey_targets')) return { results: [{ target_id: 'target_owner', target_type: 'job', career_entry_id: null, role_title: 'Platform Engineer', company_name: 'Example Co', version: 2, updated_at: '2026-07-30T00:00:00.000Z' }] };
        return { results: [] };
      },
      async run() { return { meta: { changes: 1 } }; },
    };
  },
};
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, ...flags }) }));
vi.mock('@/lib/server/session', () => ({ requireSession: async () => ({ userId: 'user_owner', email: 'owner@example.test' }) }));

import { createInterviewPractice, listPracticeTargets } from '@/lib/server/journey-practice';

const createRequest = (targetId: string) => new Request('https://aicareertest.work/v1/interview-practices', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'idempotency-key': `target-${targetId}`, origin: 'https://aicareertest.work' },
  body: JSON.stringify({ catalogItemId: 'interview_1', catalogItemVersion: 1, targetId }),
});

describe('Batch3 P1 target career/JD contract', () => {
  beforeEach(() => { calls.length = 0; allowTarget = true; });

  it('lists only owner non-expired target metadata without JD text', async () => {
    const result = await listPracticeTargets(new Request('https://aicareertest.work/v1/interview-practices?include=targets')) as { targets: Array<Record<string, unknown>> };
    expect(result.targets).toEqual([{ targetId: 'target_owner', targetType: 'job', careerEntryId: null, roleTitle: 'Platform Engineer', companyName: 'Example Co', version: 2, updatedAt: '2026-07-30T00:00:00.000Z' }]);
    const query = calls.find((call) => call.sql.includes('FROM journey_targets'))!;
    expect(query.sql).toContain('user_id=?');
    expect(query.sql).toContain('delete_at>?');
    expect(query.sql).not.toContain('jd_text');
    expect(JSON.stringify(result)).not.toContain('jd_text');
  });

  it('stores an owner target reference without copying JD text', async () => {
    const result = await createInterviewPractice(createRequest('target_owner')) as { practice: Record<string, unknown> };
    expect(result.practice.targetId).toBe('target_owner');
    const insert = calls.find((call) => call.sql.includes('INSERT INTO private_interview_practices'))!;
    expect(insert.sql).toContain('target_id');
    expect(insert.values).toContain('target_owner');
    expect(insert.sql).not.toContain('jd_text');
  });

  it('returns the same 404 for missing or foreign targets', async () => {
    allowTarget = false;
    await expect(createInterviewPractice(createRequest('foreign_target'))).rejects.toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    const lookup = calls.find((call) => call.sql.includes('FROM journey_targets'))!;
    expect(lookup.sql).toContain('target_id=? AND user_id=?');
    expect(lookup.values.slice(0, 2)).toEqual(['foreign_target', 'user_owner']);
  });
});
