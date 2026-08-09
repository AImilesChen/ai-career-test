import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { checkRateLimit } from '@/lib/server/ratelimit';
import { createCheckoutSession } from '@/lib/server/orders';

vi.mock('@/lib/server/session', () => ({ getSession: vi.fn() }));
vi.mock('@/lib/server/ratelimit', () => ({ checkRateLimit: vi.fn(), rateLimitKey: vi.fn() }));
vi.mock('@/lib/server/orders', () => ({
  createCheckoutSession: vi.fn(), expireStripeCheckoutSession: vi.fn(), findOrCreateOrderByCheckoutSessionId: vi.fn(),
  getPendingAddonOrderForEntitlement: vi.fn(), getStripeCheckoutSessionState: vi.fn(), updateOrderFromStripeWebhook: vi.fn(),
}));

import { POST } from './route';

describe('checkout POST authentication boundary', () => {
  it('rejects an anonymous session before rate limit, D1, or Stripe side effects', async () => {
    vi.mocked(getSession).mockResolvedValue({ id: 'session-1', userId: null } as never);
    const request = new NextRequest('https://example.com/api/v1/checkout/sessions', {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'key-1' },
      body: JSON.stringify({ plan: 'report', assessmentId: 'assessment-1' }),
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'sign_in_required' } });
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });
});
