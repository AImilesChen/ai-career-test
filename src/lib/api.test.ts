import { describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  buildGoogleAuthUrl,
  createApiClient,
} from './api';

describe('API contract', () => {
  it('rejects use when the public API base URL is missing and origin unavailable', async () => {
    const originalWindow = global.window;
    // @ts-expect-error simulate non-browser environment
    global.window = undefined;
    const api = createApiClient('', async () => new Response(JSON.stringify({ user: null }), { headers: { 'Content-Type': 'application/json' } }));
    await expect(api.getSession()).rejects.toBeInstanceOf(ApiError);
    global.window = originalWindow;
  });

  it('still works when NEXT_PUBLIC_API_BASE_URL is unset but window.location is available', async () => {
    global.window = { location: { origin: 'https://aicareertest.work' } } as unknown as Window & typeof globalThis;
    const calls: string[] = [];
    const api = createApiClient('', async (input) => {
      calls.push(typeof input === 'string' ? input : input.toString());
      return Response.json({ user: null });
    });
    await api.getSession();
    expect(calls[0]).toBe('https://aicareertest.work/v1/auth/session');
    // @ts-expect-error cleanup injected global
    delete global.window;
  });

  it('builds Google sign-in on the current origin when the public API base is unset', () => {
    global.window = { location: { origin: 'https://aicareertest.work' } } as unknown as Window & typeof globalThis;
    const api = createApiClient('');
    expect(api.googleAuthUrl('https://aicareertest.work/')).toBe(
      'https://aicareertest.work/v1/auth/google/start?return_to=https%3A%2F%2Faicareertest.work%2F',
    );
    // @ts-expect-error cleanup injected global
    delete global.window;
  });

  it('prefers an explicit public API base URL over the current origin', () => {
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
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({ answers: { 1: 4, 2: 5 }, draftId: 'draft-1', dataVersion: 'question-bank-v3.0.0' });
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

  it('surfaces the nested error contract returned by route handlers', async () => {
    const api = createApiClient('https://api.example.com', async () =>
      Response.json({ error: { code: 'checkout_failed', message: 'Checkout is temporarily unavailable.' } }, { status: 502 }),
    );
    await expect(api.createCheckout('report_to_resume_addon', 'assessment-1', 'order-1', 'stable-key')).rejects.toMatchObject({
      status: 502,
      code: 'checkout_failed',
      message: 'Checkout is temporarily unavailable.',
    });
  });

  it('uses a caller-supplied checkout idempotency key for redirect recovery', async () => {
    const calls: Array<[RequestInfo | URL, RequestInit | undefined]> = [];
    const api = createApiClient('https://api.example.com', async (url, init) => {
      calls.push([url, init]);
      return Response.json({ url: 'https://checkout.stripe.com/test' });
    });
    await api.createCheckout('report_to_resume_addon', 'assessment-1', 'order-1', 'stable-key');
    expect(calls[0][1]?.headers).toEqual(expect.objectContaining({ 'Idempotency-Key': 'stable-key' }));
  });

  it('loads the server-owned workspace access contract from the dedicated endpoint', async () => {
    const api = createApiClient('https://api.example.com', async (url) => {
      expect(url).toBe('https://api.example.com/v1/workspace/access');
      return Response.json({ access: 'active', product: 'resume_direction_pack', capabilities: { resumeBuilder: { state: 'available' } }, reasonCode: 'ACTIVE' });
    });
    await expect(api.getWorkspaceAccess()).resolves.toMatchObject({ access: 'active', capabilities: { resumeBuilder: { state: 'available' } } });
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

  it('requests the short-lived same-site viewer purpose explicitly', async () => {
    const fetcher = vi.fn(async () => Response.json({ url: 'https://api.example.com/signed', expiresAt: '2026-07-22T00:10:00Z' }));
    const api = createApiClient('https://api.example.com', fetcher);
    await api.getReportDownload('result-1', 'viewer');
    expect(fetcher).toHaveBeenCalledWith(
      'https://api.example.com/v1/assessments/result-1/report?purpose=viewer',
      expect.any(Object),
    );
  });

  it('rejects malformed successful responses', async () => {
    const api = createApiClient('https://api.example.com', async () => Response.json({ ok: true }));
    await expect(api.submitAssessment({ 1: 5 })).rejects.toMatchObject({ code: 'invalid_response' });
  });
});
