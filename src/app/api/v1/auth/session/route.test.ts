import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getSession, createAnonymousSession, signSession, createSessionCookieHeader, getResumeDirectionPackAccess, csrfCookieHeader } = vi.hoisted(() => ({
  getSession: vi.fn(),
  createAnonymousSession: vi.fn(),
  signSession: vi.fn(),
  createSessionCookieHeader: vi.fn(() => '__aict_session=signed; Path=/'),
  getResumeDirectionPackAccess: vi.fn(),
  csrfCookieHeader: vi.fn((token: string) => `__aict_csrf=${token}; Path=/`),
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
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: {}, SESSION_SECRET: 'test-secret' }) }));
vi.mock('@/lib/server/journey', () => ({ getResumeDirectionPackAccess }));

import { GET } from './route';

describe('auth session access summary', () => {
  beforeEach(() => {
    getSession.mockReset();
    createAnonymousSession.mockReset();
    signSession.mockReset();
    createSessionCookieHeader.mockClear();
    getResumeDirectionPackAccess.mockReset();
    csrfCookieHeader.mockClear();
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
