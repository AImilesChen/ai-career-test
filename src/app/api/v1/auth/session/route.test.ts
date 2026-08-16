import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getSession, createAnonymousSession, signSession, createSessionCookieHeader, getResumeDirectionPackAccess, csrfCookieHeader, blogRoles, isAdminUser } = vi.hoisted(() => ({
  getSession: vi.fn(),
  createAnonymousSession: vi.fn(),
  signSession: vi.fn(),
  createSessionCookieHeader: vi.fn(() => '__aict_session=signed; Path=/'),
  getResumeDirectionPackAccess: vi.fn(),
  csrfCookieHeader: vi.fn((token: string) => `__aict_csrf=${token}; Path=/`),
  blogRoles: vi.fn(),
  isAdminUser: vi.fn(),
}));

vi.mock('@/lib/server/session', () => ({
  getSession,
  createAnonymousSession,
  signSession,
  createSessionCookieHeader,
  createClearSessionCookieHeader: vi.fn(),
  csrfCookieHeader,
  revokeSession: vi.fn(),
}));
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: {}, SESSION_SECRET: 'test-secret', ADMIN_USER_IDS: 'user-1', BLOG_ENABLED: 'true' }) }));
vi.mock('@/lib/server/journey', () => ({ getResumeDirectionPackAccess }));
vi.mock('@/lib/server/blog-auth', () => ({ blogRoles }));
vi.mock('@/lib/server/admin-auth', () => ({ isAdminUser }));

import { GET } from './route';

describe('auth session access summary', () => {
  beforeEach(() => {
    getSession.mockReset();
    createAnonymousSession.mockReset();
    signSession.mockReset();
    createSessionCookieHeader.mockClear();
    getResumeDirectionPackAccess.mockReset();
    csrfCookieHeader.mockClear();
    blogRoles.mockReset();
    blogRoles.mockResolvedValue([]);
    isAdminUser.mockReset();
    isAdminUser.mockReturnValue(false);
  });

  it('returns the signed-in user and their current Resume Direction Pack access state', async () => {
    getSession.mockResolvedValue({ id: 'session-1', userId: 'user-1', email: 'owner@example.com', name: 'Owner', picture: null, csrfToken: 'csrf-signed-in' });
    getResumeDirectionPackAccess.mockResolvedValue({ state: 'active', direct: true, planDays: 90 });

    const response = await GET(new Request('https://example.test/v1/auth/session') as never);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      user: { id: 'user-1', email: 'owner@example.com' },
      access: { resumeDirectionPack: 'active' },
    });
  });

  it('returns server-derived full-site and Blog capabilities for account navigation', async () => {
    getSession.mockResolvedValue({ id: 'session-1', userId: 'user-1', email: 'owner@example.com', name: 'Owner', picture: null, csrfToken: 'csrf-signed-in' });
    getResumeDirectionPackAccess.mockResolvedValue({ state: 'active', direct: true, planDays: 90 });
    isAdminUser.mockReturnValue(true);
    blogRoles.mockResolvedValue(['editor', 'publisher', 'admin']);

    const response = await GET(new Request('https://example.test/v1/auth/session') as never);

    await expect(response.json()).resolves.toMatchObject({
      capabilities: {
        fullSiteAdmin: true,
        blog: {
          roles: ['editor', 'publisher', 'admin'],
          canView: true,
          canEdit: true,
          canPublish: true,
          canManageAccess: true,
        },
      },
    });
    expect(isAdminUser).toHaveBeenCalledWith('user-1', 'user-1');
    expect(blogRoles).toHaveBeenCalledWith('user-1');
  });

  it('fails Blog capabilities closed when role lookup is unavailable', async () => {
    getSession.mockResolvedValue({ id: 'session-1', userId: 'user-1', email: 'owner@example.com', name: 'Owner', picture: null, csrfToken: 'csrf-signed-in' });
    getResumeDirectionPackAccess.mockResolvedValue({ state: 'active', direct: true, planDays: 90 });
    isAdminUser.mockReturnValue(true);
    blogRoles.mockRejectedValue(new Error('database unavailable'));

    const response = await GET(new Request('https://example.test/v1/auth/session') as never);

    await expect(response.json()).resolves.toMatchObject({
      capabilities: {
        fullSiteAdmin: true,
        blog: { roles: [], canView: false, canEdit: false, canPublish: false, canManageAccess: false },
      },
    });
  });

  it('refreshes the browser CSRF cookie for an existing authenticated session', async () => {
    getSession.mockResolvedValue({
      id: 'session-1', userId: 'user-1', email: 'owner@example.com', name: 'Owner', picture: null,
      csrfToken: 'csrf-existing-session',
    });
    getResumeDirectionPackAccess.mockResolvedValue({ state: 'active', direct: true, planDays: 90 });

    const response = await GET(new Request('https://example.test/v1/auth/session') as never);

    expect(csrfCookieHeader).toHaveBeenCalledWith('csrf-existing-session');
    expect(response.headers.get('set-cookie')).toContain('__aict_csrf=csrf-existing-session');
  });

  it('sets matching nonempty session and CSRF cookies for a new anonymous session', async () => {
    getSession.mockResolvedValue(null);
    createAnonymousSession.mockResolvedValue({
      id: 'anonymous-session', userId: null, email: null, name: null, picture: null,
      csrfToken: 'csrf-new-session', createdAt: 1, expiresAt: 2,
    });
    signSession.mockResolvedValue('signed-anonymous-session');

    const response = await GET(new Request('https://example.test/v1/auth/session') as never);

    expect(signSession).toHaveBeenCalledWith('anonymous-session', 'test-secret');
    expect(createSessionCookieHeader).toHaveBeenCalledWith('signed-anonymous-session');
    expect(csrfCookieHeader).toHaveBeenCalledWith('csrf-new-session');
    expect(response.headers.get('set-cookie')).toContain('__aict_csrf=csrf-new-session');
  });

  it('fails closed without breaking authentication when entitlement lookup is unavailable', async () => {
    getSession.mockResolvedValue({ id: 'session-1', userId: 'user-1', email: 'owner@example.com', name: 'Owner', picture: null, csrfToken: 'csrf-signed-in' });
    getResumeDirectionPackAccess.mockRejectedValue(new Error('database unavailable'));

    const response = await GET(new Request('https://example.test/v1/auth/session') as never);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      user: { id: 'user-1' },
      access: { resumeDirectionPack: 'required' },
    });
  });
});
