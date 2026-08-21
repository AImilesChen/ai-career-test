import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sendResendEmail: vi.fn(),
  operations: [] as string[],
  changes: 1,
  rateCount: null as number | null,
}));

vi.mock('@/lib/server/resend-email', () => ({ sendResendEmail: mocks.sendResendEmail }));

import { handleFeedbackRequest } from '@/lib/server/feedback-route';

const payload = {
  type: 'bug',
  message: 'The button is stuck.',
  email: null,
  pagePath: '/test',
  browserCategory: 'Chrome',
  deviceCategory: 'desktop',
};

const environment = {
  RESEND_API_KEY: 'test-key',
  RESEND_FROM: 'AI Career Test <reports@aicareertest.work>',
  DB: {
    prepare(sql: string) {
      return {
        bind() {
          mocks.operations.push(sql);
          return {
            async run() { return { meta: { changes: mocks.changes } }; },
            async first<T>() {
              if (sql.includes('SELECT count FROM rate_limits')) {
                return (mocks.rateCount === null ? null : { count: mocks.rateCount }) as T;
              }
              return ({ id: 'fb_existing' }) as T;
            },
          };
        },
      };
    },
  },
};

function request(body: unknown, idempotencyKey = '12345678-1234-4123-8123-123456789abc') {
  return new Request('https://aicareertest.work/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.operations.length = 0;
  mocks.changes = 1;
  mocks.rateCount = null;
  mocks.sendResendEmail.mockReset().mockResolvedValue({ id: 'email_1' });
});

describe('POST /api/feedback worker route', () => {
  it('saves a valid anonymous submission and sends a notification', async () => {
    const response = await handleFeedbackRequest(request(payload), environment);
    expect(response.status).toBe(201);
    expect((await response.json()).id).toMatch(/^fb_[a-f0-9]{32}$/);
    expect(mocks.operations.some((sql) => sql.includes('INSERT OR IGNORE INTO feedback_submissions'))).toBe(true);
    expect(mocks.sendResendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'support@aicareertest.work',
      subject: '[AI Career Test Feedback] BUG',
    }));
  });

  it('does not report a save failure when email notification fails', async () => {
    mocks.sendResendEmail.mockRejectedValue(new Error('resend_failed_500_unknown'));
    const response = await handleFeedbackRequest(request(payload), environment);
    expect(response.status).toBe(201);
    expect(mocks.operations.at(-1)).toContain("notification_status = 'failed'");
  });

  it('rejects invalid content and missing idempotency without inserting feedback', async () => {
    expect((await handleFeedbackRequest(request({ ...payload, message: '' }), environment)).status).toBe(400);
    expect((await handleFeedbackRequest(request(payload, 'short'), environment)).status).toBe(400);
    expect(mocks.operations.some((sql) => sql.includes('feedback_submissions'))).toBe(false);
  });

  it('enforces the dedicated rate limit before touching feedback storage', async () => {
    mocks.rateCount = 5;
    const response = await handleFeedbackRequest(request(payload), environment);
    expect(response.status).toBe(429);
    expect(mocks.operations.some((sql) => sql.includes('feedback_submissions'))).toBe(false);
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
  });
});
