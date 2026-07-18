import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';
import * as sessionModule from '@/lib/server/session';
import * as ordersModule from '@/lib/server/orders';
import { NextRequest } from 'next/server';

describe('GET /api/v1/assessments/:id/entitlement', () => {
  beforeEach(() => {
    vi.spyOn(sessionModule, 'getSession').mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      email: 'user@example.com',
      name: 'User',
      picture: null,
      csrfToken: 'csrf-token',
      createdAt: Date.now(),
      expiresAt: Date.now() + 3600,
    });
    vi.spyOn(ordersModule, 'getActiveOrderForAssessment').mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function callRoute(id: string, checkoutSessionId?: string) {
    const url = new URL(
      `https://aicareertest.work/v1/assessments/${id}/entitlement${
        checkoutSessionId ? `?checkout_session_id=${checkoutSessionId}` : ''
      }`,
    );
    const request = new NextRequest(url);
    return GET(request, { params: Promise.resolve({ id }) });
  }

  it('returns {entitled: false} for anonymous users', async () => {
    vi.spyOn(sessionModule, 'getSession').mockResolvedValue(null);
    const response = await callRoute('ast_1');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ entitled: false });
  });

  it('returns {entitled: false} when no active order exists', async () => {
    const response = await callRoute('ast_1');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ entitled: false });
  });

  it('returns {entitled: true, plan} when an active order is found', async () => {
    vi.spyOn(ordersModule, 'getActiveOrderForAssessment').mockResolvedValue({
      id: 'order-1',
      plan: 'report',
    } as Awaited<ReturnType<typeof ordersModule.getActiveOrderForAssessment>>);
    const response = await callRoute('ast_1', 'cs_123');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ entitled: true, plan: 'report' });
  });

  it('never creates a stripe session or order', async () => {
    const createCheckoutSpy = vi.spyOn(ordersModule as unknown as Record<string, unknown>, 'createCheckoutSession' as never);
    const createOrderSpy = vi.spyOn(ordersModule as unknown as Record<string, unknown>, 'createOrder' as never);
    await callRoute('ast_1');
    expect(createCheckoutSpy).not.toHaveBeenCalled();
    expect(createOrderSpy).not.toHaveBeenCalled();
  });
});
