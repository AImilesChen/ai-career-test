import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ sql: [] as string[] }));
vi.mock('./env', () => ({ env: () => ({ DB: { prepare: (sql: string) => {
  state.sql.push(sql);
  return {
    bind: () => ({
      first: async () => ({ id: 'post-1', title: 'Allowed', status: 'draft', version: 1 }),
      run: async () => ({ meta: { changes: 1 } }),
    }),
  };
} } }) }));
vi.mock('./blog-auth', () => ({
  BlogAccessError: class BlogAccessError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } },
  blogPrivateHeaders: (response: Response) => response,
  requireBlog: vi.fn(), requireBlogWrite: vi.fn(),
}));
vi.mock('./blog-idempotency', () => ({ withBlogIdempotency: vi.fn(), atomicPublisherIdempotencyStatement: vi.fn(), prepareAtomicPublisherIdempotency: vi.fn(), replayAtomicPublisherIdempotency: vi.fn() }));

import { getPostForActor } from './blog-admin';

const actor = { tokenId: 'tok-1', label: '圆圆', persistenceUserId: 'admin-1', scopes: ['posts:view_own'] as never[] };

describe('Publisher post DTO', () => {
  beforeEach(() => { state.sql.length = 0; });

  it('selects only article fields and excludes internal CMS actor columns', async () => {
    const response = await getPostForActor(new Request('https://example.test'), 'post-1', actor);
    expect(response.status).toBe(200);
    const select = state.sql[0];
    expect(select).not.toContain('SELECT *');
    expect(select).not.toContain('created_by');
    expect(select).not.toContain('updated_by');
    expect(select).not.toContain('reviewed_by');
    expect(select).not.toContain('unpublished_by');
  });
});
