import { describe, expect, it, vi } from 'vitest';
import { JourneyError } from '@/lib/journey-contract';
import { JOURNEY_PRIVATE_TABLES, journeyResponse, mapJourneyError, privateRetentionStatements } from './journey';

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
    expect(JOURNEY_PRIVATE_TABLES).toHaveLength(8);
    expect(prepare).toHaveBeenCalledTimes(8);
    const sql = prepare.mock.calls.map(([value]) => value).join('\n');
    expect(sql).not.toMatch(/DELETE FROM growth_/);
    expect(sql).not.toMatch(/resume_scans|resume_usage_ledger/);
  });
});
