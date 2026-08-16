import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireBlog, requireBlogWrite, envMock } = vi.hoisted(() => ({
  requireBlog: vi.fn(),
  requireBlogWrite: vi.fn(),
  envMock: vi.fn(),
}));

vi.mock('./blog-auth', () => ({
  BlogAccessError: class BlogAccessError extends Error {
    constructor(public status: number, public code: string, message: string) { super(message); }
  },
  blogPrivateHeaders: (response: Response) => response,
  requireBlog,
  requireBlogWrite,
}));
vi.mock('./env', () => ({ env: envMock }));

import { BlogAccessError } from './blog-auth';
import { accessPut } from './blog-access';

type UserRow = { id: string; email: string; name: string };
type Statement = { sql: string; binds: unknown[]; runCount: number };

function database(options: { users?: UserRow[]; otherAdmin?: { user_id: string } | null } = {}) {
  const statements: Statement[] = [];
  const db = {
    prepare(sql: string) {
      const record: Statement = { sql, binds: [], runCount: 0 };
      statements.push(record);
      return {
        bind(...values: unknown[]) { record.binds = values; return this; },
        async all() {
          if (sql.includes('FROM users')) return { results: options.users || [] };
          return { results: [] };
        },
        async first() {
          if (sql.includes("role='admin'")) return options.otherAdmin ?? null;
          return null;
        },
        async run() { record.runCount += 1; return { success: true }; },
      };
    },
  };
  return { db, statements };
}

function updateRequest(body: unknown) {
  return new Request('https://example.test/v1/admin/blog/access', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-csrf-token': 'csrf' },
    body: JSON.stringify(body),
  });
}

describe('Blog access account resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireBlog.mockResolvedValue({ session: { userId: 'admin-1', csrfToken: 'csrf' }, roles: ['admin'] });
    requireBlogWrite.mockReturnValue(null);
  });

  it('resolves one existing Google account by normalized email before assigning roles', async () => {
    const { db, statements } = database({ users: [{ id: 'user-2', email: 'writer@example.com', name: 'Writer' }] });
    envMock.mockReturnValue({ DB: db, BLOG_ADMIN_USER_IDS: 'admin-1' });

    const response = await accessPut(updateRequest({ account_email: ' Writer@Example.com ', roles: ['editor'] }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      user_id: 'user-2',
      account_email: 'writer@example.com',
      name: 'Writer',
      roles: ['editor'],
    });
    const lookup = statements.find((statement) => statement.sql.includes('FROM users'));
    expect(lookup?.sql).toContain('lower(email)=?');
    expect(lookup?.sql).toContain("provider='google'");
    expect(lookup?.sql).toContain('LIMIT 2');
    expect(lookup?.binds).toEqual(['writer@example.com']);
  });

  it('stores roles as pending when the Google account has not signed in yet', async () => {
    const { db, statements } = database();
    envMock.mockReturnValue({ DB: db, BLOG_ADMIN_USER_IDS: 'admin-1' });

    const response = await accessPut(updateRequest({ account_email: ' Writer@Example.com ', roles: ['publisher'] }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      user_id: null,
      account_email: 'writer@example.com',
      name: null,
      roles: ['publisher'],
      status: 'pending',
    });
    const pendingGrant = statements.find((statement) => statement.sql.startsWith('INSERT INTO blog_role_email_grants'));
    expect(pendingGrant?.binds).toEqual(['writer@example.com', 'publisher', 'admin-1', expect.any(String)]);
  });

  it('rejects internal user IDs and ambiguous email matches instead of guessing an account', async () => {
    const { db } = database({
      users: [
        { id: 'user-2', email: 'shared@example.com', name: 'First' },
        { id: 'user-3', email: 'shared@example.com', name: 'Second' },
      ],
    });
    envMock.mockReturnValue({ DB: db, BLOG_ADMIN_USER_IDS: 'admin-1' });

    const idResponse = await accessPut(updateRequest({ user_id: 'user-2', roles: ['editor'] }));
    expect(idResponse.status).toBe(400);
    await expect(idResponse.json()).resolves.toMatchObject({ error: { code: 'INVALID_ACCESS_UPDATE' } });

    const ambiguousResponse = await accessPut(updateRequest({ account_email: 'shared@example.com', roles: ['editor'] }));
    expect(ambiguousResponse.status).toBe(409);
    await expect(ambiguousResponse.json()).resolves.toMatchObject({ error: { code: 'ACCOUNT_EMAIL_AMBIGUOUS' } });
  });

  it('revokes all database roles when an authorized admin saves an empty role set', async () => {
    const { db, statements } = database({ users: [{ id: 'user-2', email: 'writer@example.com', name: 'Writer' }] });
    envMock.mockReturnValue({ DB: db, BLOG_ADMIN_USER_IDS: 'admin-1' });

    const response = await accessPut(updateRequest({ account_email: 'writer@example.com', roles: [] }));

    expect(response.status).toBe(200);
    const revocations = statements.filter((statement) => statement.sql.startsWith('UPDATE blog_role_assignments'));
    expect(revocations).toHaveLength(3);
    expect(revocations.every((statement) => statement.runCount === 1)).toBe(true);
  });

  it('preserves the last effective database Blog Admin', async () => {
    const { db, statements } = database({ users: [{ id: 'admin-2', email: 'admin@example.com', name: 'Admin' }] });
    envMock.mockReturnValue({ DB: db, BLOG_ADMIN_USER_IDS: '' });

    const response = await accessPut(updateRequest({ account_email: 'admin@example.com', roles: [] }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'LAST_ADMIN_REQUIRED' } });
    expect(statements.some((statement) => statement.sql.startsWith('UPDATE blog_role_assignments') && statement.runCount > 0)).toBe(false);
  });

  it('rejects unauthorized and invalid-CSRF writes before accessing the database', async () => {
    requireBlog.mockRejectedValueOnce(new BlogAccessError(403, 'BLOG_FORBIDDEN', 'Forbidden.'));
    const unauthorized = await accessPut(updateRequest({ account_email: 'writer@example.com', roles: ['editor'] }));
    expect(unauthorized.status).toBe(403);

    requireBlogWrite.mockImplementationOnce(() => { throw new BlogAccessError(403, 'CSRF_INVALID', 'Invalid CSRF token.'); });
    const csrf = await accessPut(updateRequest({ account_email: 'writer@example.com', roles: ['editor'] }));
    expect(csrf.status).toBe(403);
    await expect(csrf.json()).resolves.toMatchObject({ error: { code: 'CSRF_INVALID' } });
    expect(envMock).not.toHaveBeenCalled();
  });
});
