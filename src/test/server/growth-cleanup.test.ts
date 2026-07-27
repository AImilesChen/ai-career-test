import { describe, expect, it } from 'vitest';
import { cleanupGrowthData } from '../../../worker-jobs';

describe('Career Growth scheduled lifecycle cleanup', () => {
  it('locks revoked entitlements, archives expired plans, and deletes expired private rows', async () => {
    const statements: Array<{ sql: string; values: unknown[] }> = [];
    const db = {
      prepare(sql: string) {
        const entry = { sql, values: [] as unknown[] };
        statements.push(entry);
        return {
          bind(...values: unknown[]) { entry.values = values; return this; },
          all: async () => ({ results: [] }),
          run: async () => ({ meta: { changes: 0 } }),
        };
      },
      async batch() { return []; },
    };
    const now = new Date('2026-08-01T03:17:00.000Z');
    await cleanupGrowthData({ DB: db }, now);
    expect(statements).toHaveLength(10);
    const sql = statements.map((entry) => entry.sql).join('\n');
    expect(sql).toContain("status='revoked_locked'");
    expect(sql).toContain("status='archived_readonly'");
    expect(sql).toContain("UPDATE growth_share_events SET revoked_at=COALESCE(revoked_at,?)");
    expect(sql).toContain('DELETE FROM growth_action_plans');
    expect(sql).toContain('DELETE FROM growth_entitlement_activations');
    expect(sql).toContain('DELETE FROM growth_audit_events');
    expect(sql).toContain('DELETE FROM growth_library_status');
    expect(statements[2].values).toEqual([now.toISOString(), now.toISOString()]);
  });
});
