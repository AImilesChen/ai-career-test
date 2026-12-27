import { describe, expect, it, vi } from 'vitest';
import { JourneyError } from '@/lib/journey-contract';
import { JOURNEY_PRIVATE_TABLES, getResumeDirectionPackAccess, journeyResponse, mapJourneyError, privateRetentionStatements } from './journey';

describe('Career Journey server safety layer', () => {
  it('returns private no-store/noindex responses', () => {
    const response = journeyResponse({ ok: true });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });
  it('maps disabled and owner mismatches without capability leakage', async () => {
    expect((await mapJourneyError(new JourneyError('FEATURE_DISABLED', 404))).status).toBe(404);
    expect((await mapJourneyError(new JourneyError('RESOURCE_NOT_FOUND', 404))).status).toBe(404);
    const unknown = await mapJourneyError(new Error('private resume text'));
    expect(await unknown.text()).not.toContain('private resume text');
  });
  it('cleans every private root at 30 days without touching Growth', () => {
    const statement = { bind: vi.fn(), first: vi.fn(), all: vi.fn(), run: vi.fn() };
    statement.bind.mockReturnValue(statement);
    const prepare = vi.fn((sql: string) => { void sql; return statement; });
    privateRetentionStatements({ prepare }, '2026-08-28T00:00:00.000Z');
    expect(JOURNEY_PRIVATE_TABLES).toHaveLength(8);
    expect(JOURNEY_PRIVATE_TABLES).toContain("builder_drafts");
    expect(prepare).toHaveBeenCalledTimes(9);
    const sql = prepare.mock.calls.map(([value]) => value).join('\n');
    expect(sql).not.toMatch(/DELETE FROM growth_/);
    expect(sql).not.toMatch(/resume_scans|resume_usage_ledger/);
  });
  it.each([
    [[], 'required', 0],
    [[{ order_id: 'resume-1', user_id: 'user-1', assessment_id: 'assessment-1', plan: 'resume', order_status: 'fulfilled', entitlement: 'active', original_order_id: null, created_at: '2026-08-01T00:00:00.000Z' }], 'activation_required', 0],
    [[{ order_id: 'resume-1', user_id: 'user-1', assessment_id: 'assessment-1', plan: 'resume', order_status: 'fulfilled', entitlement: 'active', original_order_id: null, created_at: '2026-08-01T00:00:00.000Z', activation_id: 'activation-1', activation_status: 'active', activated_at: '2026-08-01T00:00:00.000Z', activation_expires_local_date: '2026-10-30', activation_expires_at: '2026-10-30T00:00:00.000Z', activation_days: 90, growth_plan_id: 'growth-1', growth_status: 'active', growth_expires_local_date: '2026-10-30', growth_expires_at: '2026-10-30T00:00:00.000Z', growth_days: 90 }], 'active', 90],
  ] as const)('maps the current order and activation state to honest public access copy', async (rows, state, planDays) => {
    const statement = { bind: vi.fn(), first: vi.fn(), all: vi.fn().mockResolvedValue({ results: rows }), run: vi.fn() };
    statement.bind.mockReturnValue(statement);
    const db = { prepare: vi.fn(() => statement) };
    await expect(getResumeDirectionPackAccess(db, 'user-1', '2026-08-03T00:00:00.000Z')).resolves.toMatchObject({ state, planDays });
    expect(statement.bind).toHaveBeenCalledWith('user-1');
  });
  it('keeps a consumed add-on active when its 90-day plan remains on the original report order', async () => {
    let sql = '';
    const rows = [{
      order_id: 'addon-1', user_id: 'user-1', assessment_id: 'assessment-1', plan: 'report_to_resume_addon', order_status: 'fulfilled', entitlement: 'active', original_order_id: 'report-1', created_at: '2026-08-01T00:00:00.000Z',
      base_order_id: 'report-1', base_plan: 'report', base_user_id: 'user-1', base_assessment_id: 'assessment-1', base_status: 'fulfilled', base_entitlement: 'active',
      activation_id: 'activation-1', activation_status: 'active', activated_at: '2026-08-01T00:00:00.000Z', activation_expires_local_date: '2026-10-30', activation_expires_at: '2026-10-30T00:00:00.000Z', activation_days: 90,
      growth_plan_id: 'growth-1', growth_status: 'active', growth_expires_local_date: '2026-10-30', growth_expires_at: '2026-10-30T00:00:00.000Z', growth_days: 90,
    }];
    const statement = { bind: vi.fn(), first: vi.fn(), all: vi.fn().mockResolvedValue({ results: rows }), run: vi.fn() };
    statement.bind.mockReturnValue(statement);
    const db = { prepare: vi.fn((value: string) => { sql = value; return statement; }) };

    await expect(getResumeDirectionPackAccess(db, 'user-1', '2026-08-03T00:00:00.000Z')).resolves.toEqual({
      state: 'active', direct: true, planDays: 90,
    });
    expect(sql).toContain("gp.source_order_id=CASE WHEN o.plan='report_to_resume_addon' THEN o.original_order_id ELSE o.id END");
    expect(sql).toContain('gp.source_assessment_id=o.assessment_id');
    expect(sql).toContain('ga.source_assessment_id=o.assessment_id');
  });
});
