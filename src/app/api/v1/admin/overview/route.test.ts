import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAccessError, requireAdmin } from '@/lib/server/admin-auth';
import { getAdminOverview } from '@/lib/server/admin-overview';
import { env } from '@/lib/server/env';

vi.mock('@/lib/server/admin-auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/server/admin-auth')>('@/lib/server/admin-auth');
  return { ...actual, requireAdmin: vi.fn() };
});
vi.mock('@/lib/server/admin-overview', () => ({ getAdminOverview: vi.fn() }));
vi.mock('@/lib/server/env', () => ({ env: vi.fn() }));

import { GET } from './route';

const request = () => new Request('https://example.com/api/v1/admin/overview');

describe('admin overview route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(env).mockReturnValue({ DB: {} } as never);
  });

  it.each([
    [401, 'authentication_required'],
    [403, 'admin_forbidden'],
  ] as const)('returns %s without reading operational data', async (status, code) => {
    vi.mocked(requireAdmin).mockRejectedValue(new AdminAccessError(status, code));
    const response = await GET(request());
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error: { code } });
    expect(getAdminOverview).not.toHaveBeenCalled();
  });

  it('returns no-store data only after admin authorization', async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ userId: 'admin-1' } as never);
    vi.mocked(getAdminOverview).mockResolvedValue({ summary: { usersTotal: 1 } } as never);
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(await response.json()).toEqual({ summary: { usersTotal: 1 } });
  });
});
