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

import { requirePublisherToken, tokenCreate, tokenList, tokenRevoke, tokenRotate } from './blog-publisher-token';

type Statement = { sql: string; binds: unknown[]; runs: number };
function database(options: { tokenRow?: Record<string, unknown> | null; list?: Record<string, unknown>[] } = {}) {
  const statements: Statement[] = [];
  const db = {
    prepare(sql: string) {
      const record: Statement = { sql, binds: [], runs: 0 };
      statements.push(record);
      return {
        bind(...values: unknown[]) { record.binds = values; return this; },
        async first() {
          if (sql.includes('FROM blog_publisher_tokens') && sql.includes('token_hash')) return options.tokenRow ?? null;
          if (sql.includes('FROM blog_publisher_tokens') && sql.includes('WHERE id=?')) return options.tokenRow ?? null;
          if (sql.includes('request_count')) return { request_count: 1 };
          return null;
        },
        async all() { return { results: options.list || [] }; },
        async run() { record.runs += 1; return { success: true, meta: { changes: 1 } }; },
      };
    },
    async batch(items: unknown[]) { return items; },
  };
  return { db, statements };
}

function adminRequest(path: string, body?: unknown) {
  return new Request(`https://example.test${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'content-type': 'application/json', 'x-csrf-token': 'csrf' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('Blog Publisher tokens', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireBlog.mockResolvedValue({ session: { userId: 'admin-1', csrfToken: 'csrf' }, roles: ['admin'] });
    requireBlogWrite.mockReturnValue(null);
  });

  it('issues a one-time plaintext token while persisting only its SHA-256 hash and fixed publisher scopes', async () => {
    const { db, statements } = database();
    envMock.mockReturnValue({ DB: db });

    const response = await tokenCreate(adminRequest('/v1/admin/blog/tokens', { label: '圆圆' }));
    const body = await response.json() as { token: string; token_record: { label: string; scopes: string[] } };

    expect(response.status).toBe(201);
    expect(body.token).toMatch(/^aict_pub_[A-Za-z0-9_-]{43}$/);
    expect(body.token_record).toMatchObject({ label: '圆圆', scopes: ['posts:read-own', 'posts:create', 'posts:update-own', 'posts:publish-own', 'posts:unpublish-own', 'media:upload'] });
    const insert = statements.find((statement) => statement.sql.startsWith('INSERT INTO blog_publisher_tokens'));
    expect(insert).toBeTruthy();
    expect(insert?.binds).not.toContain(body.token);
    const persistedHash = String(insert?.binds[3]);
    const actualHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.token)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    expect(persistedHash).toBe(actualHash);
  });

  it('lists metadata without exposing token hashes or plaintext', async () => {
    const { db } = database({ list: [{ id: 'tok-1', label: '圆圆', token_prefix: 'aict_pub_abcd', status: 'active', scopes_json: '["posts:create"]' }] });
    envMock.mockReturnValue({ DB: db });

    const response = await tokenList(adminRequest('/v1/admin/blog/tokens'));
    const body = await response.json() as { tokens: Record<string, unknown>[] };

    expect(body.tokens[0]).toMatchObject({ id: 'tok-1', label: '圆圆', scopes: ['posts:create'] });
    expect(JSON.stringify(body)).not.toContain('token_hash');
  });

  it('authenticates only active unexpired Bearer tokens and records bounded usage', async () => {
    const { db, statements } = database({ tokenRow: { id: 'tok-1', label: '圆圆', status: 'active', scopes_json: '["posts:create"]', created_by: 'admin-1', expires_at: '2099-01-01T00:00:00.000Z' } });
    envMock.mockReturnValue({ DB: db, BLOG_ENABLED: 'true' });

    const actor = await requirePublisherToken(new Request('https://example.test/v1/blog/publisher/posts', { headers: { authorization: 'Bearer aict_pub_valid_secret' } }));

    expect(actor).toMatchObject({ tokenId: 'tok-1', label: '圆圆', persistenceUserId: 'admin-1', scopes: ['posts:create'] });
    expect(statements.some((statement) => statement.sql.includes('blog_publisher_rate_limits') && statement.runs === 1)).toBe(true);
    expect(statements.some((statement) => statement.sql.includes('last_used_at') && statement.runs === 1)).toBe(true);
  });

  it('revokes and rotates a token without returning the old secret', async () => {
    const { db, statements } = database({ tokenRow: { id: 'tok-1', label: '圆圆', status: 'active', created_by: 'admin-1' } });
    envMock.mockReturnValue({ DB: db });

    const revoked = await tokenRevoke(adminRequest('/v1/admin/blog/tokens/tok-1/revoke', {}), 'tok-1');
    expect(revoked.status).toBe(200);
    expect(statements.some((statement) => statement.sql.startsWith("UPDATE blog_publisher_tokens SET status='revoked'"))).toBe(true);
    expect(statements.some((statement) => statement.sql.includes('blog_publisher_operation_guards'))).toBe(true);

    const rotated = await tokenRotate(adminRequest('/v1/admin/blog/tokens/tok-1/rotate', {}), 'tok-1');
    const body = await rotated.json() as { token: string; token_record: { rotated_from_id: string } };
    expect(rotated.status).toBe(201);
    expect(body.token).toMatch(/^aict_pub_/);
    expect(body.token_record.rotated_from_id).toBe('tok-1');
    expect(statements.some((statement) => statement.sql.includes('UPDATE blog_publisher_post_owners SET token_id=?'))).toBe(true);
    expect(requireBlogWrite).toHaveBeenCalledTimes(2);
  });

  it('fails closed for missing and expired bearer credentials', async () => {
    const { db } = database({ tokenRow: { id: 'tok-1', label: '圆圆', status: 'active', scopes_json: '[]', created_by: 'admin-1', expires_at: '2020-01-01T00:00:00.000Z' } });
    envMock.mockReturnValue({ DB: db, BLOG_ENABLED: 'true' });

    await expect(requirePublisherToken(new Request('https://example.test/v1/blog/publisher/posts'))).rejects.toMatchObject({ status: 401, code: 'PUBLISHER_TOKEN_REQUIRED' });
    await expect(requirePublisherToken(new Request('https://example.test/v1/blog/publisher/posts', { headers: { authorization: 'Bearer aict_pub_expired_secret' } }))).rejects.toMatchObject({ status: 401, code: 'PUBLISHER_TOKEN_INVALID' });
  });
});
