import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requirePublisherToken: vi.fn(),
  publisherOwnsPost: vi.fn(),
  createPostForActor: vi.fn(),
  listPostsForToken: vi.fn(),
  getPostForActor: vi.fn(),
  patchPostForActor: vi.fn(),
  transitionPostForActor: vi.fn(),
}));
vi.mock('./blog-publisher-token', () => ({
  requirePublisherToken: mocks.requirePublisherToken,
  publisherOwnsPost: mocks.publisherOwnsPost,
  requirePublisherScope: (actor: { scopes: string[] }, scope: string) => {
    if (!actor.scopes.includes(scope)) {
      const error = new Error('Publisher scope required.') as Error & { status: number; code: string };
      error.status = 403; error.code = 'PUBLISHER_SCOPE_REQUIRED'; throw error;
    }
  },
}));
vi.mock('./blog-admin', () => ({
  createPostForActor: mocks.createPostForActor,
  listPostsForToken: mocks.listPostsForToken,
  getPostForActor: mocks.getPostForActor,
  patchPostForActor: mocks.patchPostForActor,
  transitionPostForActor: mocks.transitionPostForActor,
  blogApiError: (error: { status?: number; code?: string; message?: string }) => Response.json({ error: { code: error.code || 'BLOG_UNAVAILABLE', message: error.message } }, { status: error.status || 503 }),
}));

import { publisherCreate, publisherGet, publisherList, publisherPatch, publisherPublish, publisherUnpublish } from './blog-publisher-api';

const actor = { tokenId: 'tok-1', label: '圆圆', persistenceUserId: 'admin-1', scopes: ['posts:read-own', 'posts:create', 'posts:update-own', 'posts:publish-own', 'posts:unpublish-own'] };
const request = (path: string, method = 'GET') => new Request(`https://example.test${path}`, { method, headers: { authorization: 'Bearer aict_pub_valid', 'idempotency-key': 'op-1', 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });

describe('Token-scoped Blog publisher API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePublisherToken.mockResolvedValue(actor);
    mocks.publisherOwnsPost.mockResolvedValue(true);
    mocks.listPostsForToken.mockResolvedValue(Response.json({ posts: [] }));
    mocks.createPostForActor.mockResolvedValue(Response.json({ id: 'post-1', status: 'draft' }, { status: 201 }));
    mocks.getPostForActor.mockResolvedValue(Response.json({ post: { id: 'post-1' } }));
    mocks.patchPostForActor.mockResolvedValue(Response.json({ id: 'post-1', version: 2 }));
    mocks.transitionPostForActor.mockResolvedValue(Response.json({ id: 'post-1', status: 'published' }));
  });

  it('lists and creates posts only through the authenticated token actor', async () => {
    expect((await publisherList(request('/v1/blog/publisher/posts'))).status).toBe(200);
    expect((await publisherCreate(request('/v1/blog/publisher/posts', 'POST'))).status).toBe(201);
    expect(mocks.listPostsForToken).toHaveBeenCalledWith(actor);
    expect(mocks.createPostForActor).toHaveBeenCalledWith(expect.any(Request), actor, '/v1/blog/publisher/posts');
  });

  it('allows read, update, publish and unpublish only for posts owned by the token', async () => {
    expect((await publisherGet(request('/v1/blog/publisher/posts/post-1'), 'post-1')).status).toBe(200);
    expect((await publisherPatch(request('/v1/blog/publisher/posts/post-1', 'PATCH'), 'post-1')).status).toBe(200);
    expect((await publisherPublish(request('/v1/blog/publisher/posts/post-1/publish', 'POST'), 'post-1')).status).toBe(200);
    expect((await publisherUnpublish(request('/v1/blog/publisher/posts/post-1/unpublish', 'POST'), 'post-1')).status).toBe(200);
    expect(mocks.transitionPostForActor).toHaveBeenNthCalledWith(1, expect.any(Request), 'post-1', 'published', actor, '/v1/blog/publisher/posts/post-1/publish');
    expect(mocks.transitionPostForActor).toHaveBeenNthCalledWith(2, expect.any(Request), 'post-1', 'unpublished', actor, '/v1/blog/publisher/posts/post-1/unpublish');
  });

  it('fails closed without the required scope or ownership', async () => {
    mocks.publisherOwnsPost.mockResolvedValueOnce(false);
    const notOwned = await publisherPatch(request('/v1/blog/publisher/posts/post-2', 'PATCH'), 'post-2');
    expect(notOwned.status).toBe(404);
    expect(mocks.patchPostForActor).not.toHaveBeenCalled();

    mocks.requirePublisherToken.mockResolvedValueOnce({ ...actor, scopes: ['posts:read-own'] });
    const forbidden = await publisherCreate(request('/v1/blog/publisher/posts', 'POST'));
    expect(forbidden.status).toBe(403);
    expect(mocks.createPostForActor).not.toHaveBeenCalled();
  });
});
