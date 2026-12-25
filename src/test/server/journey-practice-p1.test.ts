import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Link = { id: string; userId: string; sourceType: string; sourceId: string; growthPlanId: string; growthActionId: string; label: string; createdAt: string; deletedAt: string | null };
// Run inside the fixture's plan, irrespective of the machine clock.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-08-06T12:00:00Z')); });
afterEach(() => { vi.useRealTimers(); });

const calls: Array<{ sql: string; values: unknown[] }> = [];
const idem = new Map<string, { requestHash: string; status: string; responseJson?: string }>();
let link: Link | null = null;
const flags = { PRIVATE_INTERVIEW_PRACTICE_ENABLED: 'true', JOURNEY_TASK_LINKS_ENABLED: 'true' };
const db = {
  prepare(sql: string) {
    const call = { sql, values: [] as unknown[] }; calls.push(call);
    return {
      bind(...values: unknown[]) { call.values = values; return this; },
      async first() {
        if (sql.includes('FROM orders o')) return { direct: 1, plan_days: 30 };
        if (sql.includes('INSERT INTO growth_rate_limits')) return { request_count: 1 };
        if (sql.includes('growth_idempotency_keys WHERE scope=')) {
          const item = idem.get(`${call.values[0]}:${call.values[1]}`);
          return item ? { request_hash: item.requestHash, status: item.status, response_json: item.responseJson } : null;
        }
        if (sql.includes('FROM private_interview_practices WHERE id=')) return { id: call.values[0] };
        if (sql.includes('FROM growth_action_items i JOIN')) return { id: call.values[0] };
        if (sql.includes('FROM journey_task_links WHERE')) {
          if (!link) return null;
          const includeDeleted = !sql.includes('deleted_at IS NULL');
          if (!includeDeleted && link.deletedAt) return null;
          return { id: link.id, growth_plan_id: link.growthPlanId, label: link.label, created_at: link.createdAt, deleted_at: link.deletedAt };
        }
        return null;
      },
      async all() {
        if (sql.includes('FROM orders o')) return { results: [{
          order_id: 'resume-1', user_id: 'user_owner', assessment_id: 'assessment-1', plan: 'resume', order_status: 'fulfilled', entitlement: 'active', original_order_id: null, created_at: '2026-08-01T00:00:00.000Z',
          base_order_id: null, base_user_id: null, base_assessment_id: null, base_status: null, base_entitlement: null,
          activation_id: 'resume-1', activation_status: 'active', activated_at: '2026-08-01T00:00:00.000Z', activation_expires_at: '2026-10-30T00:00:00.000Z', activation_days: 90,
          growth_plan_id: 'plan-1', growth_status: 'active', growth_expires_at: '2026-10-30T00:00:00.000Z', growth_days: 90,
        }] };
        return { results: [] };
      },
      async run() {
        if (sql.includes('INSERT INTO growth_idempotency_keys')) {
          idem.set(`${call.values[0]}:${call.values[1]}`, { requestHash: String(call.values[2]), status: 'processing' });
        } else if (sql.includes("UPDATE growth_idempotency_keys SET status='completed'")) {
          const item = idem.get(`${call.values[2]}:${call.values[3]}`)!; item.status = 'completed'; item.responseJson = String(call.values[0]);
        } else if (sql.includes('INSERT INTO journey_task_links')) {
          link = { id: String(call.values[0]), userId: String(call.values[1]), sourceType: String(call.values[2]), sourceId: String(call.values[3]), growthPlanId: String(call.values[4]), growthActionId: String(call.values[5]), label: String(call.values[6]), createdAt: String(call.values[7]), deletedAt: null };
        } else if (sql.includes('UPDATE journey_task_links SET deleted_at=')) {
          if (link && link.id === call.values[1] && link.userId === call.values[2] && !link.deletedAt) link.deletedAt = String(call.values[0]);
        } else if (sql.includes('UPDATE journey_task_links SET growth_plan_id=')) {
          if (link && link.userId === call.values[3]) { link.growthPlanId = String(call.values[0]); link.label = String(call.values[1]); link.deletedAt = null; }
        }
        return { meta: { changes: 1 } };
      },
    };
  },
};
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, ...flags }) }));
vi.mock('@/lib/server/session', () => ({ requireSession: async () => ({ userId: 'user_owner', email: 'owner@example.test' }) }));

import { createJourneyTaskLink, deleteJourneyTaskLink } from '@/lib/server/journey-practice';

const payload = (label: string) => ({ sourceType: 'private_interview_practice', sourceId: 'practice_1', growthPlanId: 'plan_1', growthActionId: 'action_1', label });
const mutationHeaders = (key: string) => ({ 'content-type': 'application/json', 'idempotency-key': key, origin: 'https://aicareertest.work' });
const request = (body: object, key: string) => new Request('https://aicareertest.work/v1/journey-task-links', { method: 'POST', headers: mutationHeaders(key), body: JSON.stringify(body) });

describe('Batch3 P1 journey link repair', () => {
  beforeEach(() => { calls.length = 0; idem.clear(); link = null; });

  it('restores the owner soft-deleted relation and leaves exactly one active link', async () => {
    const first = await createJourneyTaskLink(request(payload('First label'), 'create-key-0001')) as { link: { id: string } };
    await deleteJourneyTaskLink(new Request(`https://aicareertest.work/v1/journey-task-links/${first.link.id}`, { method: 'DELETE', headers: mutationHeaders('delete-key-001'), body: '{}' }), first.link.id);
    const recreated = await createJourneyTaskLink(request(payload('Restored label'), 'create-key-0002')) as { link: { id: string; label: string } };

    expect(recreated.link.id).toBe(first.link.id);
    expect(recreated.link.label).toBe('Restored label');
    expect(link).toMatchObject({ id: first.link.id, label: 'Restored label', deletedAt: null });
    expect(calls.filter((call) => call.sql.includes('INSERT INTO journey_task_links'))).toHaveLength(1);
  });

  it('returns the stored label for a duplicate active relation', async () => {
    await createJourneyTaskLink(request(payload('Stored label'), 'create-key-0003'));
    const duplicate = await createJourneyTaskLink(request(payload('Different request label'), 'create-key-0004')) as { link: { label: string } };
    expect(duplicate.link.label).toBe('Stored label');
    expect(link?.label).toBe('Stored label');
  });

  it('rejects the same idempotency key with a different payload', async () => {
    await createJourneyTaskLink(request(payload('Stored label'), 'same-key-0001'));
    await expect(createJourneyTaskLink(request(payload('Changed label'), 'same-key-0001'))).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' });
  });
});
