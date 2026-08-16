import { BlogAccessError } from './blog-auth';
import { blogApiError, createPostForActor, getPostForActor, listPostsForToken, patchPostForActor, transitionPostForActor } from './blog-admin';
import { publisherOwnsPost, requirePublisherScope, requirePublisherToken, type PublisherScope } from './blog-publisher-token';

async function actorWith(request: Request, scope: PublisherScope) {
  const actor = await requirePublisherToken(request);
  requirePublisherScope(actor, scope);
  return actor;
}
async function owned(request: Request, postId: string, scope: PublisherScope) {
  const actor = await actorWith(request, scope);
  if (!(await publisherOwnsPost(actor, postId))) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
  return actor;
}

export async function publisherList(request: Request): Promise<Response> {
  try { const actor = await actorWith(request, 'posts:read-own'); return await listPostsForToken(actor); }
  catch (error) { return blogApiError(error); }
}
export async function publisherCreate(request: Request): Promise<Response> {
  try { const actor = await actorWith(request, 'posts:create'); return await createPostForActor(request, actor, '/v1/blog/publisher/posts'); }
  catch (error) { return blogApiError(error); }
}
export async function publisherGet(request: Request, postId: string): Promise<Response> {
  try { const actor = await owned(request, postId, 'posts:read-own'); return await getPostForActor(request, postId, actor); }
  catch (error) { return blogApiError(error); }
}
export async function publisherPatch(request: Request, postId: string): Promise<Response> {
  try { const actor = await owned(request, postId, 'posts:update-own'); return await patchPostForActor(request, postId, actor); }
  catch (error) { return blogApiError(error); }
}
export async function publisherPublish(request: Request, postId: string): Promise<Response> {
  try { const actor = await owned(request, postId, 'posts:publish-own'); return await transitionPostForActor(request, postId, 'published', actor, `/v1/blog/publisher/posts/${postId}/publish`); }
  catch (error) { return blogApiError(error); }
}
export async function publisherUnpublish(request: Request, postId: string): Promise<Response> {
  try { const actor = await owned(request, postId, 'posts:unpublish-own'); return await transitionPostForActor(request, postId, 'unpublished', actor, `/v1/blog/publisher/posts/${postId}/unpublish`); }
  catch (error) { return blogApiError(error); }
}
