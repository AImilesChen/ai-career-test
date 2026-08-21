import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleFeedbackNotificationRelay } from './feedback-notification-relay';

const payload = {
  id: 'fb_1234567890abcdef', type: 'bug', message: 'The button is broken.', email: null,
  pagePath: '/pricing', browserCategory: 'Chrome', deviceCategory: 'desktop', createdAt: '2026-08-21T05:00:00.000Z',
};

afterEach(() => vi.unstubAllGlobals());

describe('feedback notification relay', () => {
  it('is unavailable without the exact internal secret', async () => {
    const response = await handleFeedbackNotificationRelay(new Request('https://site/_feedback/notify', {
      method: 'POST', body: JSON.stringify(payload), headers: { 'X-Feedback-Relay-Secret': 'wrong' },
    }), { FEEDBACK_RELAY_SECRET: 'correct' });
    expect(response.status).toBe(404);
  });

  it('sends a validated notification through the main worker Resend binding', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ id: 'email_1' }));
    vi.stubGlobal('fetch', fetcher);
    const response = await handleFeedbackNotificationRelay(new Request('https://site/_feedback/notify', {
      method: 'POST', body: JSON.stringify(payload), headers: { 'X-Feedback-Relay-Secret': 'secret' },
    }), { FEEDBACK_RELAY_SECRET: 'secret', RESEND_API_KEY: 'resend-key', RESEND_FROM: 'AI Career Test <support@aicareertest.work>' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 'email_1' });
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
