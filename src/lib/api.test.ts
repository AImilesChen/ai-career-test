import { describe, expect, it } from 'vitest';
import {
  ApiConfigurationError,
  buildGoogleAuthUrl,
  createApiClient,
} from './api';

describe('API contract', () => {
  it('rejects use when the public API base URL is missing', async () => {
    const api = createApiClient('', async () => new Response());
    await expect(api.getSession()).rejects.toBeInstanceOf(ApiConfigurationError);
  });

  it('builds a same-site return URL for direct Google OAuth', () => {
    expect(
      buildGoogleAuthUrl('https://api.example.com/', 'https://aicareertest.work/results/abc'),
    ).toBe(
      'https://api.example.com/v1/auth/google/start?return_to=https%3A%2F%2Faicareertest.work%2Fresults%2Fabc',
    );
  });

  it('sends assessment answers to the real API contract with idempotency', async () => {
    const calls: Array<[RequestInfo | URL, RequestInit | undefined]> = [];
    const api = createApiClient('https://api.example.com', async (url, init) => {
      calls.push([url, init]);
      return Response.json({ id: 'result-123' });
    });
    await expect(api.submitAssessment({ 1: 4, 2: 5 }, { draftId: 'draft-1', idempotencyKey: 'request-1' })).resolves.toEqual({ id: 'result-123' });
    expect(calls[0][0]).toBe('https://api.example.com/v1/assessments');
    expect(calls[0][1]).toMatchObject({
      method: 'POST',
      credentials: 'include',
      headers: expect.objectContaining({ 'Idempotency-Key': 'request-1' }),
    });
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({ answers: { 1: 4, 2: 5 }, draftId: 'draft-1' });
  });

  it('surfaces a structured API failure without treating it as a result', async () => {
    const api = createApiClient('https://api.example.com', async () =>
      Response.json({ code: 'assessment_expired', message: 'Assessment expired.' }, { status: 410 }),
    );
    await expect(api.getAssessment('old')).rejects.toMatchObject({
      status: 410,
      code: 'assessment_expired',
      message: 'Assessment expired.',
    });
  });

  it('loads only backend-verified order and entitlement state', async () => {
    const api = createApiClient('https://api.example.com', async (url) => {
      expect(url).toBe('https://api.example.com/v1/orders/by-checkout-session/test_session');
      return Response.json({ id: 'order-1', status: 'fulfilled', entitlement: 'active', plan: 'report' });
    });
    await expect(api.getOrderByCheckoutSession('test_session')).resolves.toMatchObject({
      id: 'order-1', status: 'fulfilled', entitlement: 'active',
    });
  });

  it('requires an expiring HTTPS URL for report download', async () => {
    const api = createApiClient('https://api.example.com', async () =>
      Response.json({ url: 'https://r2.example.com/signed', expiresAt: '2026-07-22T00:00:00Z' }),
    );
    await expect(api.getReportDownload('result-1')).resolves.toEqual({
      url: 'https://r2.example.com/signed', expiresAt: '2026-07-22T00:00:00Z',
    });
  });

  it('rejects malformed successful responses', async () => {
    const api = createApiClient('https://api.example.com', async () => Response.json({ ok: true }));
    await expect(api.submitAssessment({ 1: 5 })).rejects.toMatchObject({ code: 'invalid_response' });
  });
});
