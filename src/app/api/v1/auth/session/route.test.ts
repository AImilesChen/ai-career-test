import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getSession, getResumeDirectionPackAccess } = vi.hoisted(() => ({
  getSession: vi.fn(),
  getResumeDirectionPackAccess: vi.fn(),
}));

vi.mock('@/lib/server/session', () => ({
  getSession,
  createAnonymousSession: vi.fn(),
  signSession: vi.fn(),
  createSessionCookieHeader: vi.fn(),
  createClearSessionCookieHeader: vi.fn(),
  revokeSession: vi.fn(),
}));
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: {}, SESSION_SECRET: 'test-secret' }) }));
vi.mock('@/lib/server/journey', () => ({ getResumeDirectionPackAccess }));

import { GET } from './route';

describe('auth session access summary', () => {
  beforeEach(() => {
    getSession.mockReset();
    getResumeDirectionPackAccess.mockReset();
  });

  it('returns the signed-in user and their current Resume Direction Pack access state', async () => {
    getSession.mockResolvedValue({ id: 'session-1', userId: 'user-1', email: 'owner@example.com', name: 'Owner', picture: null });
    getResumeDirectionPackAccess.mockResolvedValue({ state: 'active', direct: true, planDays: 90 });

    const response = await GET(new Request('https://example.test/v1/auth/session') as never);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      user: { id: 'user-1', email: 'owner@example.com' },
      access: { resumeDirectionPack: 'active' },
    });
  });

  it('fails closed without breaking authentication when entitlement lookup is unavailable', async () => {
    getSession.mockResolvedValue({ id: 'session-1', userId: 'user-1', email: 'owner@example.com', name: 'Owner', picture: null });
    getResumeDirectionPackAccess.mockRejectedValue(new Error('database unavailable'));

    const response = await GET(new Request('https://example.test/v1/auth/session') as never);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      user: { id: 'user-1' },
      access: { resumeDirectionPack: 'required' },
    });
  });
});
