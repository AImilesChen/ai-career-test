import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { getOrderByCheckoutSessionId, getSession, resourceOwnedBySession } = vi.hoisted(() => ({
  getOrderByCheckoutSessionId: vi.fn(),
  getSession: vi.fn(),
  resourceOwnedBySession: vi.fn(),
}));

vi.mock('@/lib/server/orders', () => ({ getOrderByCheckoutSessionId }));
vi.mock('@/lib/server/session', () => ({ getSession }));
vi.mock('@/lib/server/authz', () => ({ resourceOwnedBySession }));

import { GET } from './route';

describe('GET order by checkout session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ id: 'session-1', userId: 'user-1' });
    resourceOwnedBySession.mockReturnValue(true);
  });

  it('returns the owned assessment id needed for the paid report path', async () => {
    getOrderByCheckoutSessionId.mockResolvedValue({
      id: 'order-1',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'report',
      assessmentId: 'assessment-1',
      amount: 999,
      currency: 'usd',
      createdAt: '2026-08-01T00:00:00.000Z',
    });

    const response = await GET(
      new NextRequest('https://aicareertest.work/v1/orders/by-checkout-session/cs_test_1'),
      { params: Promise.resolve({ id: 'cs_test_1' }) },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      id: 'order-1',
      assessmentId: 'assessment-1',
      status: 'fulfilled',
      entitlement: 'active',
    });
  });
});
