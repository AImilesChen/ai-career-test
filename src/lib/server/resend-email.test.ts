import { describe, expect, it, vi } from 'vitest';
import { sendResendEmail } from './resend-email';

const request = {
  apiKey: 'test-api-key',
  from: 'reports@example.com',
  to: 'user@example.com',
  subject: 'Report',
  text: 'Secure link',
};

describe('Resend email client', () => {
  it('requires a provider message id before accepting delivery', async () => {
    await expect(sendResendEmail(request, vi.fn(async () => Response.json({}, { status: 200 })))).rejects.toThrow('resend_invalid_success_response');
  });

  it('persists an actionable provider code without leaking provider text', async () => {
    const fetcher = vi.fn(async () => Response.json({ name: 'validation_error', message: 'sensitive recipient detail' }, { status: 403 }));
    await expect(sendResendEmail(request, fetcher)).rejects.toThrow('resend_failed_403_validation_error');
  });

  it('validates sender and recipient before calling the provider', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(sendResendEmail({ ...request, from: 'not-an-email' }, fetcher)).rejects.toThrow('resend_from_invalid');
    await expect(sendResendEmail({ ...request, to: 'not-an-email' }, fetcher)).rejects.toThrow('recipient_email_invalid');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('accepts a display name with a valid sender address', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ id: 'email_1' }));
    await expect(sendResendEmail({ ...request, from: 'AI Career Test <reports@example.com>' }, fetcher)).resolves.toEqual({ id: 'email_1' });
  });

  it('uses the Resend array recipient contract and returns the message id', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ id: 'email_1' }));
    await expect(sendResendEmail(request, fetcher)).resolves.toEqual({ id: 'email_1' });
    const init = fetcher.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({ from: request.from, to: [request.to] });
  });
});
