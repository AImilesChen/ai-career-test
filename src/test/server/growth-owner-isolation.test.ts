import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<{ sql: string; values: unknown[] }> = [];
const db = {
  prepare(sql: string) {
    const entry = { sql, values: [] as unknown[] };
    calls.push(entry);
    return {
      bind(...values: unknown[]) { entry.values = values; return this; },
      async first() {
        if (sql.includes('INSERT INTO growth_rate_limits')) return { total: 1 };
        return null;
      },
      async all() { return { results: [] }; },
      async run() { return { meta: { changes: 1 } }; },
    };
  },
  async batch() { return []; },
};

vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, GROWTH_ENABLED: 'true', APP_URL: 'https://aicareertest.work' }) }));
vi.mock('@/lib/server/session', () => ({ requireSession: async () => ({ userId: 'user_owner', email: 'owner@example.test' }) }));

import { getGrowthPlan } from '@/lib/server/growth';

describe('Growth owner isolation', () => {
  beforeEach(() => { calls.length = 0; });

  it('never loads a plan by caller-controlled id without the authenticated owner predicate', async () => {
    const request = new Request('https://aicareertest.work/v1/growth/plans/growth_foreign');
    await expect(getGrowthPlan(request, 'growth_foreign')).rejects.toMatchObject({ status: 404, code: 'PLAN_NOT_FOUND' });
    const planLookup = calls.find((entry) => entry.sql.includes('FROM growth_action_plans WHERE id=?'));
    expect(planLookup?.sql).toContain('AND user_id=?');
    expect(planLookup?.values).toEqual(['growth_foreign', 'user_owner']);
  });

  it('keeps recommendation direction and recent practice reads owner-scoped without loading private answer text', () => {
    const source = readFileSync(`${process.cwd()}/src/lib/server/growth.ts`, 'utf8');
    const recentQuery = source.match(/SELECT p\.id,p\.catalog_item_id,p\.status,p\.updated_at,e\.title[\s\S]*?LIMIT 3/)?.[0] || '';
    const directionQuery = source.match(/SELECT target_career_id,target_career_label FROM growth_action_plans[\s\S]*?LIMIT 1/)?.[0] || '';

    expect(recentQuery).toContain('p.user_id=?');
    expect(recentQuery).not.toContain('answer_text');
    expect(recentQuery).not.toContain('reflection_text');
    expect(directionQuery).toContain('user_id=?');
  });
});
