import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Run inside the fixture's plan, irrespective of the machine clock.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-08-06T12:00:00Z')); });
afterEach(() => { vi.useRealTimers(); });

const calls: Array<{ sql: string; values: unknown[] }> = [];
let batched: Array<{ sql: string; values: unknown[] }> = [];

const plan = {
  id: 'growth_plan_1', user_id: 'user_owner', source_order_id: 'order_1', source_assessment_id: 'assessment_1',
  target_career_id: 'product-manager', target_career_label: 'Product Manager', duration_days: 90,
  cadence: 'balanced', timezone: 'UTC', status: 'draft', template_version: 'growth-v1', plan_version: 1,
  start_local_date: '2026-07-27', expires_local_date: '2026-10-25', expiry_at: '2026-10-25T00:00:00.000Z',
  delete_at: '2026-11-08T00:00:00.000Z', created_at: '2026-07-27T00:00:00.000Z', updated_at: '2026-07-27T00:00:00.000Z',
};

const db = {
  prepare(sql: string) {
    const entry = { sql, values: [] as unknown[] };
    calls.push(entry);
    return {
      sql,
      values: entry.values,
      bind(...values: unknown[]) { entry.values = values; this.values = values; return this; },
      async first() {
        if (sql.includes('INSERT INTO growth_rate_limits')) return { request_count: 1 };
        if (sql.includes('SELECT request_hash,status,response_json')) return null;
        if (sql.includes('SELECT * FROM growth_action_plans WHERE id=?')) return plan;
        if (sql.includes("SELECT 1 ok FROM orders")) return { ok: 1 };
        if (sql.includes("status='active' AND id<>?")) return null;
        return null;
      },
      async all() {
        if (sql.includes('SELECT id,status,due_local_date FROM growth_action_items')) {
          return { results: [{ id: 'growth_item_1', status: 'not_started', due_local_date: '2026-08-03' }] };
        }
        if (sql.includes('SELECT DISTINCT local_date FROM growth_checkins')) return { results: [] };
        return { results: [] };
      },
      async run() { return { meta: { changes: 1 } }; },
    };
  },
  async batch(statements: Array<{ sql: string; values: unknown[] }>) { batched = statements; return statements.map(() => ({ meta: { changes: 1 }, results: [] })); },
};

vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, GROWTH_ENABLED: 'true', APP_URL: 'https://aicareertest.work' }) }));
vi.mock('@/lib/server/session', () => ({ requireSession: async () => ({ userId: 'user_owner', email: 'owner@example.test' }) }));

import { updateGrowthPlan } from '@/lib/server/growth';

describe('Growth plan version continuity', () => {
  beforeEach(() => { calls.length = 0; batched = []; });

  it('carries action items to the incremented plan version when plan status changes', async () => {
    const request = new Request('https://aicareertest.work/v1/growth/plans/growth_plan_1', {
      method: 'PATCH',
      headers: { Origin: 'https://aicareertest.work', 'Sec-Fetch-Site': 'same-origin', 'If-Match': '1', 'Idempotency-Key': 'growth-version-1' },
      body: JSON.stringify({ status: 'active' }),
    });

    await updateGrowthPlan(request, 'growth_plan_1');

    const carryForward = batched.find((statement) => statement.sql.includes('UPDATE growth_action_items'));
    expect(carryForward?.sql).toContain('SET plan_version=?');
    expect(carryForward?.values).toEqual([2, expect.any(String), 'growth_plan_1', 1]);
  });
});
