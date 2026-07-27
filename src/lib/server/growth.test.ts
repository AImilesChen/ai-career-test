import { describe, expect, it } from 'vitest';
import { assertMutableGrowthRequest, dueLocalDate, idempotencyKey, resolveGrowthAllowance, sha256Text, zonedLocalMidnightUtc } from '@/lib/server/growth';

describe('growth server safety contract', () => {
  it('maps only active fulfilled existing entitlements without changing them', () => {
    expect(resolveGrowthAllowance([])).toBe(0);
    expect(resolveGrowthAllowance([{ plan: 'report', status: 'fulfilled', entitlement: 'active' }])).toBe(30);
    expect(resolveGrowthAllowance([{ plan: 'resume', status: 'fulfilled', entitlement: 'active' }])).toBe(90);
    expect(resolveGrowthAllowance([{ plan: 'resume', status: 'refunded', entitlement: 'revoked' }])).toBe(0);
  });

  it('rejects cross-site mutable requests', () => {
    try {
      assertMutableGrowthRequest(new Request('https://aicareertest.work/v1/growth/plans', { method: 'POST', headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } }), ['https://aicareertest.work']);
      throw new Error('expected rejection');
    } catch (error) {
      expect((error as { code?: string }).code).toBe('CSRF_REJECTED');
    }
    expect(() => assertMutableGrowthRequest(new Request('https://aicareertest.work/v1/growth/plans', { method: 'POST', headers: { origin: 'https://aicareertest.work', 'sec-fetch-site': 'same-origin' } }), ['https://aicareertest.work'])).not.toThrow();
  });

  it('computes due dates using date-only arithmetic', () => {
    expect(dueLocalDate('2026-03-07', 1)).toBe('2026-03-08');
    expect(dueLocalDate('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('converts lifecycle boundaries from local midnight across DST', () => {
    expect(zonedLocalMidnightUtc('2026-03-08', 'America/New_York')).toBe('2026-03-08T05:00:00.000Z');
    expect(zonedLocalMidnightUtc('2026-11-02', 'America/New_York')).toBe('2026-11-02T05:00:00.000Z');
  });

  it('requires a bounded idempotency key for every mutable request', () => {
    expect(idempotencyKey(new Request('https://aicareertest.work/v1/growth/plans', { headers: { 'Idempotency-Key': 'growth-request-123' } }))).toBe('growth-request-123');
    expect(() => idempotencyKey(new Request('https://aicareertest.work/v1/growth/plans'))).toThrow('IDEMPOTENCY_KEY_REQUIRED');
    expect(() => idempotencyKey(new Request('https://aicareertest.work/v1/growth/plans', { headers: { 'Idempotency-Key': 'short' } }))).toThrow('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('hashes share tokens without storing the raw token', async () => {
    expect(await sha256Text('one-time-token')).toMatch(/^[a-f0-9]{64}$/);
    expect(await sha256Text('one-time-token')).toBe(await sha256Text('one-time-token'));
  });
});
