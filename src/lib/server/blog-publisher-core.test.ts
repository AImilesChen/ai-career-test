import { describe, expect, it, vi } from 'vitest';

vi.mock('./env', () => ({ env: () => ({ DB: {} }) }));
vi.mock('./blog-auth', () => ({
  BlogAccessError: class BlogAccessError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } },
  blogPrivateHeaders: (response: Response) => response,
  requireBlog: vi.fn(),
  requireBlogWrite: vi.fn(),
}));
vi.mock('./blog-idempotency', () => ({
  withBlogIdempotency: vi.fn(),
  prepareAtomicPublisherIdempotency: vi.fn().mockResolvedValue({ claim: { actorUserId: 'publisher-token:tok-1', endpoint: '/v1/blog/publisher/posts', resourceId: '', key: 'key-1', requestHash: 'hash', createdAt: '2026-08-16T00:00:00Z' } }),
  atomicPublisherIdempotencyStatement: vi.fn(),
  replayAtomicPublisherIdempotency: vi.fn(),
}));

import { createPostForActor, publisherTransitionAllowed, transitionPostForActor } from './blog-admin';

const actor = { tokenId: 'tok-1', label: '圆圆', persistenceUserId: 'admin-1', scopes: ['posts:create'] as never[] };

describe('Publisher request bounds', () => {
  it('supports the restricted create, publish, unpublish, edit, and republish lifecycle', () => {
    expect(publisherTransitionAllowed('draft', 'published')).toBe(true);
    expect(publisherTransitionAllowed('published', 'unpublished')).toBe(true);
    // Editing an unpublished post intentionally keeps its public state unpublished.
    expect(publisherTransitionAllowed('unpublished', 'published')).toBe(true);
    expect(publisherTransitionAllowed('archived', 'published')).toBe(false);
  });

  it('rejects an oversized request while streaming before JSON parsing or database writes', async () => {
    const request = new Request('https://example.test/v1/blog/publisher/posts', {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'key-1' }, body: JSON.stringify({ content_source: 'x'.repeat(321_000) }),
    });
    await expect(createPostForActor(request, actor, '/v1/blog/publisher/posts')).rejects.toMatchObject({ status: 413, code: 'PUBLISHER_BODY_TOO_LARGE' });
  });

  it('rejects null and primitive JSON as INVALID_JSON', async () => {
    for (const body of ['null', '[]', '"text"']) {
      const request = new Request('https://example.test/v1/blog/publisher/posts', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'key-1' }, body });
      await expect(createPostForActor(request, actor, '/v1/blog/publisher/posts')).rejects.toMatchObject({ status: 400, code: 'INVALID_JSON' });
    }
  });

  it('requires the client to supply If-Match before publish or unpublish', async () => {
    const request = new Request('https://example.test/v1/blog/publisher/posts/post-1/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': 'publish-key-1' },
      body: JSON.stringify({ change_summary: 'Publish approved draft' }),
    });

    await expect(transitionPostForActor(request, 'post-1', 'published', actor, '/v1/blog/publisher/posts/post-1/publish'))
      .rejects.toMatchObject({ status: 400, code: 'IF_MATCH_REQUIRED' });
  });
});
