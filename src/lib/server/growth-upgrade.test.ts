import { describe, expect, it, vi } from 'vitest';
import { downgradeGrowthUpgrade, planGrowthUpgrade, reconcileGrowthUpgrade } from './growth-upgrade';

describe('Resume Direction Pack Growth upgrade', () => {
  it('keeps an unactivated 90-day entitlement ready without creating a plan', () => {
    expect(planGrowthUpgrade(null, null)).toEqual({
      state: 'ready_to_activate',
      allowanceDays: 90,
      mutation: 'none',
    });
  });

  it('extends one existing 30-day plan to 90 days from its original activation date', () => {
    expect(planGrowthUpgrade({
      durationDays: 30,
      startLocalDate: '2026-08-01',
      expiresLocalDate: '2026-08-31',
      timezone: 'UTC',
    }, { id: 'growth-plan-1' })).toEqual({
      state: 'active',
      allowanceDays: 90,
      expiresLocalDate: '2026-10-30',
      planId: 'growth-plan-1',
      mutation: 'upgrade_existing',
    });
  });

  it('reuses an existing 90-day activation and never creates a second plan', () => {
    expect(planGrowthUpgrade({
      durationDays: 90,
      startLocalDate: '2026-08-01',
      expiresLocalDate: '2026-10-30',
      timezone: 'UTC',
    }, { id: 'growth-plan-1' })).toEqual({
      state: 'active',
      allowanceDays: 90,
      expiresLocalDate: '2026-10-30',
      planId: 'growth-plan-1',
      mutation: 'none',
    });
  });

  it('uses the exact original order and updates one existing plan atomically', async () => {
    const sql: string[] = [];
    const rows: unknown[] = [
      { user_id: 'user-1', assessment_id: 'ast-1', original_order_id: 'report-1' },
      { source_snapshot_json: '{}', duration_days: 30, timezone: 'UTC', start_local_date: '2026-08-01', expires_local_date: '2026-08-31', plan_id: 'plan-1' },
      { expires_local_date: '2026-10-30', plan_id: 'plan-1' },
    ];
    const db = {
      prepare(statement: string) {
        sql.push(statement);
        const prepared = {
          bind: vi.fn(),
          first: vi.fn(async () => rows.shift() ?? null),
          run: vi.fn(async () => ({ meta: { changes: 1 } })),
        };
        prepared.bind.mockReturnValue(prepared);
        return prepared;
      },
      batch: vi.fn(async () => [
        { results: [] }, { results: [] }, { results: [] }, { results: [{ id: 'plan-1' }] },
      ]),
    };

    await expect(reconcileGrowthUpgrade('addon-1', db as never)).resolves.toEqual({
      state: 'active', allowanceDays: 90, expiresLocalDate: '2026-10-30', planId: 'plan-1',
    });
    expect(sql.join('\n')).toContain('ga.source_order_id=?');
    expect(sql.join('\n')).toContain('original.id=addon.original_order_id');
    expect(sql.join('\n')).toContain("'invalid'");
    expect(sql.join('\n')).toContain('WHERE NOT EXISTS');
    expect(sql.join('\n')).not.toContain('SET source_order_id=');
    expect(sql.join('\n')).not.toContain('INSERT INTO growth_action_plans');
    expect(db.batch).toHaveBeenCalledTimes(1);
  });

  it('downgrades the same plan to its original 30-day window when the add-on is refunded', async () => {
    const sql: string[] = [];
    const db = {
      prepare(statement: string) {
        sql.push(statement);
        const prepared = {
          bind: vi.fn(),
          first: vi.fn(async () => ({
            user_id: 'user-1', assessment_id: 'ast-1', original_order_id: 'report-1',
            expires_local_date: '2026-08-31', expiry_at: '2026-08-31T00:00:00.000Z', delete_at: '2026-09-14T00:00:00.000Z',
          })),
          run: vi.fn(async () => ({ meta: { changes: 1 } })),
        };
        prepared.bind.mockReturnValue(prepared);
        return prepared;
      },
      batch: vi.fn(async () => [{ results: [] }, { results: [] }]),
    };

    await downgradeGrowthUpgrade('addon-1', db as never);
    expect(sql.join('\n')).toContain('SET duration_days=30');
    expect(sql.join('\n')).toContain("status='refunded'");
    expect(sql.join('\n')).not.toContain('SET source_order_id=');
  });
});
