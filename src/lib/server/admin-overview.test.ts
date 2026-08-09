import { describe, expect, it, vi } from 'vitest';
import { resendDomainHealth } from './admin-overview';

describe('admin runtime integration health', () => {
  it('reports the configured sender domain without exposing provider ids or DNS records', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ data: [
      { id: 'sensitive-provider-id', name: 'aicareertest.work', status: 'verified', records: [{ value: 'secret-dns-value' }] },
    ] }));
    const result = await resendDomainHealth({ RESEND_API_KEY: 'test-key', RESEND_FROM: 'AI Career Test <reports@aicareertest.work>' }, fetcher);
    expect(result).toEqual({ domain: 'aicareertest.work', status: 'verified' });
    expect(JSON.stringify(result)).not.toContain('sensitive-provider-id');
    expect(JSON.stringify(result)).not.toContain('secret-dns-value');
  });

  it('distinguishes absent domains and provider failures', async () => {
    await expect(resendDomainHealth(
      { RESEND_API_KEY: 'test-key', RESEND_FROM: 'reports@aicareertest.work' },
      vi.fn<typeof fetch>(async () => Response.json({ data: [] })),
    )).resolves.toEqual({ domain: 'aicareertest.work', status: 'domain_absent' });
    await expect(resendDomainHealth(
      { RESEND_API_KEY: 'test-key', RESEND_FROM: 'reports@aicareertest.work' },
      vi.fn<typeof fetch>(async () => new Response(null, { status: 403 })),
    )).resolves.toEqual({ domain: 'aicareertest.work', status: 'provider_error', httpStatus: 403 });
  });
});
