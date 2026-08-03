import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getSession, all } = vi.hoisted(() => ({ getSession: vi.fn(), all: vi.fn() }));
vi.mock('@/lib/server/session', () => ({ getSession }));
vi.mock('@/lib/server/env', () => ({
  env: () => ({ DB: { prepare: vi.fn(() => ({ bind: vi.fn(() => ({ all })) })) } }),
}));

import { GET } from './route';

describe('GET workspace purchase records', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ userId: 'user-1' });
  });

  it('returns only the owned order fields needed for minimal purchase details', async () => {
    all.mockResolvedValue({ results: [{
      order_id: 'order-1', assessment_id: 'assessment-1', plan: 'report', status: 'fulfilled', entitlement: 'active',
      amount: 999, currency: 'usd', original_order_id: null, fulfilled_at: '2026-08-01T00:00:00Z', created_at: '2026-08-01T00:00:00Z', report_status: 'ready',
      checkout_session_id: 'cs_should_not_leave_server', payment_intent_id: 'pi_should_not_leave_server',
    }] });

    const response = await GET(new Request('https://aicareertest.work/v1/workspace'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.resources).toEqual([expect.objectContaining({
      orderId: 'order-1', amount: 999, currency: 'usd', originalOrderId: null,
    })]);
    expect(JSON.stringify(body)).not.toContain('cs_should_not_leave_server');
    expect(JSON.stringify(body)).not.toContain('pi_should_not_leave_server');
  });

  it('does not query or return purchase records without authentication', async () => {
    getSession.mockResolvedValue(null);
    const response = await GET(new Request('https://aicareertest.work/v1/workspace'));
    expect(response.status).toBe(401);
    expect(all).not.toHaveBeenCalled();
  });
});
