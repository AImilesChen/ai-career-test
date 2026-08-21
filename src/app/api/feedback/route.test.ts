import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  sendResendEmail: vi.fn(),
  operations: [] as string[],
  changes: 1,
}));

vi.mock('@/lib/server/ratelimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  rateLimitKey: () => 'feedback:test-ip',
}));
vi.mock('@/lib/server/resend-email', () => ({ sendResendEmail: mocks.sendResendEmail }));
vi.mock('@/lib/server/crypto', () => ({ generateId: () => 'fb_route_1' }));
vi.mock('@/lib/server/env', () => ({
  env: () => ({
    RESEND_API_KEY: 'test-key',
    RESEND_FROM: 'AI Career Test <reports@aicareertest.work>',
    DB: {
      prepare(sql: string) {
        return {
          bind() {
            mocks.operations.push(sql);
            return {
              async run() { return { meta: { changes: mocks.changes } }; },
              async first<T>() { return ({ id: 'fb_existing' }) as T; },
            };
          },
        };
      },
    },
  }),
}));

import { POST } from './route';

const payload = {
  type: 'bug',
  message: 'The button is stuck.',
  email: null,
  pagePath: '/test',
  browserCategory: 'Chrome',
  deviceCategory: 'desktop',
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
  mocks.checkRateLimit.mockReset().mockResolvedValue({ allowed: true });
  mocks.sendResendEmail.mockReset().mockResolvedValue({ id: 'email_1' });
});

describe('POST /api/feedback', () => {
  it('saves a valid anonymous submission and sends a notification', async () => {
    const response = await POST(request(payload));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: 'fb_route_1' });
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('feedback:test-ip', 5, 600);
    expect(mocks.operations[0]).toContain('INSERT OR IGNORE INTO feedback_submissions');
    expect(mocks.sendResendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'support@aicareertest.work',
      subject: '[AI Career Test Feedback] BUG',
    }));
  });

  it('does not report a save failure when email notification fails', async () => {
    mocks.sendResendEmail.mockRejectedValue(new Error('resend_failed_500_unknown'));
    const response = await POST(request(payload));
    expect(response.status).toBe(201);
    expect(mocks.operations.at(-1)).toContain("notification_status = 'failed'");
  });

  it('rejects invalid content and missing idempotency without inserting', async () => {
    expect((await POST(request({ ...payload, message: '' }))).status).toBe(400);
    expect((await POST(request(payload, 'short'))).status).toBe(400);
    expect(mocks.operations).toHaveLength(0);
  });

  it('enforces the dedicated rate limit before touching feedback storage', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false });
    const response = await POST(request(payload));
    expect(response.status).toBe(429);
    expect(mocks.operations).toHaveLength(0);
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
  });
});
