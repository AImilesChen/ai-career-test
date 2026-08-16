import { beforeEach, describe, expect, it, vi } from 'vitest';

const { envMock, storedBinds } = vi.hoisted(() => ({
  envMock: vi.fn(),
  storedBinds: [] as unknown[][],
}));

vi.mock('./env', () => ({ env: envMock }));

import { buildGoogleAuthUrl, findOrCreateUser, requireVerifiedGoogleEmail } from './oauth';

describe('Google OAuth return target', () => {
  beforeEach(() => {
    storedBinds.length = 0;
    envMock.mockReset();
    envMock.mockReturnValue({
      DB: {
        prepare() {
          return {
            bind(...values: unknown[]) { storedBinds.push(values); return this; },
            async run() { return { success: true }; },
          };
        },
      },
      BASE_URL: 'https://aicareertest.work',
      FRONTEND_ORIGIN: 'https://aicareertest.work',
      GOOGLE_CLIENT_ID: 'test-client',
      GOOGLE_REDIRECT_URI: 'https://aicareertest.work/v1/auth/google/callback',
    });
  });

  it('stores the exact same-origin CMS path and query for callback redirect', async () => {
    const returnTo = 'https://aicareertest.work/admin/blog/posts/post-1/edit?tab=review';

    const result = await buildGoogleAuthUrl(returnTo);

    expect(result.state.returnTo).toBe(returnTo);
    expect(storedBinds[0]?.[3]).toBe(returnTo);
  });

  it.each([
    'https://evil.example/admin/blog',
    '//evil.example/admin/blog',
    '/admin/blog',
  ])('fails an unapproved OAuth return target closed: %s', async (returnTo) => {
    const result = await buildGoogleAuthUrl(returnTo);

    expect(result.state.returnTo).toBe('/');
    expect(storedBinds[0]?.[3]).toBe('/');
  });
});

describe('Google OAuth blog role activation', () => {
  it('rejects an email claim that Google has not verified', () => {
    expect(() => requireVerifiedGoogleEmail({ email: 'writer@example.com', email_verified: false }))
      .toThrow('Google email is not verified');
    expect(requireVerifiedGoogleEmail({ email: ' Writer@Example.com ', email_verified: true }))
      .toBe('writer@example.com');
  });

  it('activates pending email grants after resolving an existing Google user', async () => {
    const statements: Array<{ sql: string; binds: unknown[] }> = [];
    let batchSql: string[] = [];
    envMock.mockReturnValue({
      DB: {
        prepare(sql: string) {
          const record = { sql, binds: [] as unknown[] };
          statements.push(record);
          return {
            sql,
            bind(...values: unknown[]) { record.binds = values; return this; },
            async first() { return sql.includes('FROM users') ? { id: 'user-2' } : null; },
            async all() {
              return sql.includes('blog_role_email_grants')
                ? { results: [{ role: 'publisher', granted_by: 'admin-1', granted_at: '2026-08-16T17:00:00.000Z' }] }
                : { results: [] };
            },
            async run() { return { success: true }; },
          };
        },
        async batch(items: Array<{ sql: string }>) {
          batchSql = items.map((item) => item.sql);
          return items.map(() => ({ success: true }));
        },
      },
    });

    await findOrCreateUser('google-sub', ' Writer@Example.com ', 'Writer', null);

    const pendingLookup = statements.find((statement) => statement.sql.includes('blog_role_email_grants'));
    expect(pendingLookup?.binds).toEqual(['writer@example.com']);
    expect(batchSql.some((statement) => statement.startsWith('INSERT INTO blog_role_assignments'))).toBe(true);
    expect(batchSql.some((statement) => statement.startsWith('UPDATE blog_role_email_grants'))).toBe(true);
  });
});
