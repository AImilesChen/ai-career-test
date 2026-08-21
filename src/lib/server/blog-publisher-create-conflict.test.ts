import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  batch: vi.fn(),
  prepare: vi.fn(),
  replayAtomicPublisherIdempotency: vi.fn(),
}));

vi.mock('./env', () => ({
  env: () => ({ DB: { batch: mocks.batch, prepare: mocks.prepare } }),
}));
vi.mock('./blog-auth', () => ({
  BlogAccessError: class BlogAccessError extends Error {
    constructor(public status: number, public code: string, message: string) { super(message); }
  },
  blogPrivateHeaders: (response: Response) => response,
  requireBlog: vi.fn(),
  requireBlogWrite: vi.fn(),
}));
vi.mock('./blog-idempotency', () => ({
  withBlogIdempotency: vi.fn(),
  prepareAtomicPublisherIdempotency: vi.fn().mockResolvedValue({
    claim: {
      actorUserId: 'publisher-token:tok-1',
      endpoint: '/v1/blog/publisher/posts',
      resourceId: '',
      key: 'key-1',
      requestHash: 'hash',
      createdAt: '2026-08-16T00:00:00Z',
    },
  }),
  atomicPublisherIdempotencyStatement: vi.fn(() => ({ kind: 'idempotency' })),
  replayAtomicPublisherIdempotency: mocks.replayAtomicPublisherIdempotency,
}));

import { createPostForActor } from './blog-admin';

const actor = {
  tokenId: 'tok-1',
  label: 'Publisher',
  persistenceUserId: 'admin-1',
  scopes: ['posts:create'] as never[],
};

function validRequest() {
  return new Request('https://example.test/v1/blog/publisher/posts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': 'key-1' },
    body: JSON.stringify({
      title: 'A valid publisher article title',
      slug: 'existing-publisher-slug',
      excerpt: 'This excerpt is deliberately long enough to satisfy the minimum validation requirement.',
      content_source: 'Article body.',
      category_id: 'career-planning',
      seo_title: 'A unique SEO title for this request',
    }),
  });
}

describe('Publisher create conflicts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.batch.mockRejectedValue(new Error('D1_ERROR: UNIQUE constraint failed: blog_posts.slug'));
    mocks.replayAtomicPublisherIdempotency.mockResolvedValue(null);
    mocks.prepare.mockImplementation((sql: string) => {
      const statement = {
        bind: vi.fn(() => statement),
        first: vi.fn(async () => sql.includes('FROM blog_posts WHERE slug=')
          ? { slug: 'existing-publisher-slug', seo_title: 'Existing SEO title' }
          : null),
      };
      return statement;
    });
  });

  it('returns a stable slug conflict instead of masking a duplicate as BLOG_UNAVAILABLE', async () => {
    await expect(createPostForActor(validRequest(), actor, '/v1/blog/publisher/posts'))
      .rejects.toMatchObject({ status: 409, code: 'POST_SLUG_CONFLICT' });
  });
});
