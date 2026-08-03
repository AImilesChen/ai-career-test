import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getSession, getWorkspaceAccess } = vi.hoisted(() => ({ getSession: vi.fn(), getWorkspaceAccess: vi.fn() }));
vi.mock('@/lib/server/session', () => ({ getSession }));
vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: {} }) }));
vi.mock('@/lib/server/workspace-access', () => ({ getWorkspaceAccess }));

import { GET } from './route';

describe('GET /v1/workspace/access', () => {
  beforeEach(() => { getSession.mockReset(); getWorkspaceAccess.mockReset(); });

  it('requires an authenticated Google account', async () => {
    getSession.mockResolvedValue(null);
    const response = await GET(new Request('https://example.test/v1/workspace/access') as never);
    expect(response.status).toBe(401);
  });

  it('returns the server-owned access contract and does not let the client derive entitlement', async () => {
    getSession.mockResolvedValue({ userId: 'user-1' });
    getWorkspaceAccess.mockResolvedValue({ access: 'active', product: 'resume_direction_pack', sourceOrderId: 'report-1', upgradeOrderId: 'addon-1', assessmentId: 'assessment-1', activatedAt: '2026-08-01T00:00:00.000Z', expiresAt: '2026-10-30T00:00:00.000Z', capabilities: { resumeBuilder: { state: 'available' } }, reasonCode: 'ACTIVE' });
    const response = await GET(new Request('https://example.test/v1/workspace/access') as never);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ access: 'active', capabilities: { resumeBuilder: { state: 'available' } } });
    expect(getWorkspaceAccess).toHaveBeenCalledWith({}, 'user-1');
  });

  it('fails closed instead of returning partial access when the resolver is unavailable', async () => {
    getSession.mockResolvedValue({ userId: 'user-1' });
    getWorkspaceAccess.mockRejectedValue(new Error('db unavailable'));
    const response = await GET(new Request('https://example.test/v1/workspace/access') as never);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'workspace_access_unavailable' } });
  });
});
