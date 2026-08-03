import { describe, expect, it, vi } from 'vitest';
import { auditEntitlementConsistency } from '../../../worker-jobs';

describe('workspace entitlement consistency monitor', () => {
  it('emits one count-only alert without user or order identifiers when drift exists', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const statement = { bind: vi.fn(), all: vi.fn().mockResolvedValue({ results: [{ invalid_order_families: 1, activation_plan_drift: 2 }] }), run: vi.fn() };
    statement.bind.mockReturnValue(statement);
    const DB = { prepare: vi.fn((sql: string) => { void sql; return statement; }), batch: vi.fn() };
    await expect(auditEntitlementConsistency({ DB } as never)).resolves.toEqual({ invalidOrderFamilies: 1, activationPlanDrift: 2 });
    const sql = String(DB.prepare.mock.calls[0]?.[0] || '');
    expect(sql).toContain('LEFT JOIN growth_action_plans p');
    expect(sql).toContain('p.id IS NULL');
    expect(sql).toContain('a.duration_days<>90');
    expect(sql).toContain('p.duration_days<>90');
    expect(sql).toContain('p.expires_local_date<>a.expires_local_date');
    expect(error).toHaveBeenCalledWith('[workspace_entitlement_consistency]', JSON.stringify({ invalidOrderFamilies: 1, activationPlanDrift: 2 }));
    expect(error.mock.calls.flat().join(' ')).not.toMatch(/user-|order-|assessment-/);
    error.mockRestore();
  });
});
