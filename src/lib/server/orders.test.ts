import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCheckoutSession, expireStripeCheckoutSession, getStripeCheckoutSessionState, PLAN_AMOUNTS } from './orders';

describe('PLAN_AMOUNTS', () => {
  beforeEach(() => {
    process.env.STRIPE_MODE = 'test';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete process.env.STRIPE_TEST_SECRET_KEY;
    delete process.env.STRIPE_MODE;
    delete process.env.STRIPE_TEST_PRICE_REPORT;
    delete process.env.STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON;
    delete process.env.BASE_URL;
  });

  it('matches the frozen one-time USD prices in cents', () => {
    expect(PLAN_AMOUNTS).toEqual({ report: 999, resume: 1999, report_to_resume_addon: 1000 });
  });

  it('expires an add-on Stripe session before the server idempotency claim rotates', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-02T00:00:00Z'));
    process.env.STRIPE_TEST_SECRET_KEY = 'sk_test_example';
    process.env.STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON = 'price-addon';
    process.env.BASE_URL = 'https://app.example';
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockImplementation(async (input) => String(input).includes('/v1/prices/')
      ? Response.json({ id: 'price-addon', active: true, type: 'one_time', unit_amount: 1000, currency: 'usd', livemode: false })
      : Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/test' }));
    vi.stubGlobal('fetch', fetcher);

    await createCheckoutSession('report_to_resume_addon', 'assessment-1', 'order-1', 'server-key');

    const init = fetcher.mock.calls[1][1] as RequestInit;
    const body = new URLSearchParams(String(init.body));
    const expiresAt = Number(body.get('expires_at'));
    expect(expiresAt - Math.floor(Date.now() / 1000)).toBe(23 * 60 * 60);
  });

  it('lets the hosted Checkout collect a promotion code without changing the configured Price', async () => {
    process.env.STRIPE_TEST_SECRET_KEY=['sk','test','promo'].join('_');
    process.env.STRIPE_TEST_PRICE_REPORT = 'price-report';
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockImplementation(async (input) => String(input).includes('/v1/prices/')
      ? Response.json({ id: 'price-report', active: true, type: 'one_time', unit_amount: 999, currency: 'usd', livemode: false })
      : Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/test' }));
    vi.stubGlobal('fetch', fetcher);

    await createCheckoutSession('report', 'assessment-1');

    const init = fetcher.mock.calls[1][1] as RequestInit;
    const body = new URLSearchParams(String(init.body));
    expect(body.get('allow_promotion_codes')).toBe('true');
    expect(body.get('line_items[0][price]')).toBe('price-report');
  });

  it('reuses identical Stripe idempotency headers and expiry parameters after a D1 claim takeover', async () => {
    process.env.STRIPE_TEST_SECRET_KEY = 'sk_test_example';
    process.env.STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON = 'price-addon';
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockImplementation(async (input) => String(input).includes('/v1/prices/')
      ? Response.json({ id: 'price-addon', active: true, type: 'one_time', unit_amount: 1000, currency: 'usd', livemode: false })
      : Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/test' }));
    vi.stubGlobal('fetch', fetcher);

    await createCheckoutSession('report_to_resume_addon', 'assessment-1', 'order-1', 'stable-generation', 2_100_000);
    await createCheckoutSession('report_to_resume_addon', 'assessment-1', 'order-1', 'stable-generation', 2_100_000);

    const first = fetcher.mock.calls[1][1] as RequestInit;
    const second = fetcher.mock.calls[3][1] as RequestInit;
    expect((first.headers as Record<string, string>)['Idempotency-Key'])
      .toBe((second.headers as Record<string, string>)['Idempotency-Key']);
    expect(new URLSearchParams(String(first.body)).get('expires_at')).toBe('2100000');
    expect(String(second.body)).toBe(String(first.body));
  });

  it('checks Stripe before replacing a completed add-on checkout claim', async () => {
    process.env.STRIPE_TEST_SECRET_KEY='sk_test_example';
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(Response.json({ id: 'cs_test_1', status: 'expired', url: null }));
    vi.stubGlobal('fetch', fetcher);

    await expect(getStripeCheckoutSessionState('cs_test_1')).resolves.toEqual({ status: 'expired', url: null });
    expect(fetcher).toHaveBeenCalledWith(
      'https://api.stripe.com/v1/checkout/sessions/cs_test_1',
      { headers: { Authorization: 'Bearer sk_test_example' } },
    );
  });

  it('expires an abandoned Stripe session before rotating to a new checkout generation', async () => {
    process.env.STRIPE_TEST_SECRET_KEY='sk_test_example';
    const fetcher = vi.fn<typeof fetch>();
    fetcher.mockResolvedValue(Response.json({ id: 'cs_test_1', status: 'expired' }));
    vi.stubGlobal('fetch', fetcher);

    await expect(expireStripeCheckoutSession('cs_test_1')).resolves.toBe(true);
    expect(fetcher).toHaveBeenCalledWith(
      'https://api.stripe.com/v1/checkout/sessions/cs_test_1/expire',
      expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer sk_test_example' }) }),
    );
  });
});
