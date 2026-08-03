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
    const prepare = vi.fn((_sql: string) => statement);
    privateRetentionStatements({ prepare }, '2026-08-28T00:00:00.000Z');
    expect(JOURNEY_PRIVATE_TABLES).toHaveLength(7);
    expect(prepare).toHaveBeenCalledTimes(7);
    const sql = prepare.mock.calls.map(([value]) => value).join('\n');
    expect(sql).not.toMatch(/DELETE FROM growth_/);
    expect(sql).not.toMatch(/resume_scans|resume_usage_ledger/);
  });
  it.each([
    [{ direct: 0, plan_days: 0 }, 'required', 0],
    [{ direct: 1, plan_days: 0 }, 'activation_required', 0],
    [{ direct: 1, plan_days: 90 }, 'active', 90],
  ] as const)('maps the current order and activation state to honest public access copy', async (row, state, planDays) => {
    const statement = { bind: vi.fn(), first: vi.fn().mockResolvedValue(row), all: vi.fn(), run: vi.fn() };
    statement.bind.mockReturnValue(statement);
    const db = { prepare: vi.fn(() => statement) };
    await expect(getResumeDirectionPackAccess(db, 'user-1', '2026-08-03T00:00:00.000Z')).resolves.toMatchObject({ state, planDays });
    expect(statement.bind).toHaveBeenCalledWith(
      '2026-08-03T00:00:00.000Z', '2026-08-03T00:00:00.000Z',
      '2026-08-03T00:00:00.000Z', '2026-08-03T00:00:00.000Z', 'user-1',
    );
  });
  it('keeps a consumed add-on active when its 90-day plan remains on the original report order', async () => {
    let sql = '';
    const statement = {
      bind: vi.fn(),
      first: vi.fn().mockResolvedValue({ direct: 1, plan_days: 90 }),
      all: vi.fn(),
      run: vi.fn(),
    };
    statement.bind.mockReturnValue(statement);
    const db = { prepare: vi.fn((value: string) => { sql = value; return statement; }) };

    await expect(getResumeDirectionPackAccess(db, 'user-1', '2026-08-03T00:00:00.000Z')).resolves.toEqual({
      state: 'active', direct: true, planDays: 90,
    });
    expect(sql).toContain("gp.source_order_id=CASE WHEN o.plan='report_to_resume_addon' THEN o.original_order_id ELSE o.id END");
    expect(sql).toContain('gp.source_assessment_id=o.assessment_id');
    expect(sql).toContain('gap.source_assessment_id=o.assessment_id');
  });
});
