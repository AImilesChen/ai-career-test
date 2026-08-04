import { beforeEach, describe, expect, it, vi } from 'vitest';

const { boundRows } = vi.hoisted(() => ({ boundRows: [] as unknown[][] }));
const db = {
  prepare: vi.fn(() => ({
    bind: (...values: unknown[]) => {
      boundRows.push(values);
      return { run: async () => ({ success: true }) };
    },
  })),
};

vi.mock('@/lib/server/env', () => ({ env: () => ({ DB: db, SESSION_SECRET: 'test-secret' }) }));

import { createAnonymousSession, createUserSession, csrfCookieHeader } from './session';

describe('session CSRF provisioning', () => {
  beforeEach(() => {
    boundRows.length = 0;
    db.prepare.mockClear();
  });

  it('emits a script-readable CSRF cookie without the HttpOnly attribute', () => {
    const header = csrfCookieHeader('csrf-browser-readable');
    expect(header).toContain('__aict_csrf=csrf-browser-readable');
    expect(header).toContain('Secure');
    expect(header).toContain('SameSite=Lax');
    expect(header).not.toMatch(/HttpOnly/i);
  });

  it('returns the same nonempty CSRF token persisted for a new anonymous session', async () => {
    const session = await createAnonymousSession();
    expect(session.csrfToken).toMatch(/^[a-f0-9]{32}$/);
    expect(boundRows[0]?.[5]).toBe(session.csrfToken);
  });

  it('returns the same nonempty CSRF token persisted for a new user session', async () => {
    const session = await createUserSession('user-1', 'owner@example.test', 'Owner', null);
    expect(session.csrfToken).toMatch(/^[a-f0-9]{32}$/);
    expect(boundRows[0]?.[5]).toBe(session.csrfToken);
  });
});
