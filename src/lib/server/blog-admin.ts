import { env } from './env';
import { BlogAccessError, blogPrivateHeaders, requireBlog, requireBlogWrite } from './blog-auth';
import { atomicPublisherIdempotencyStatement, prepareAtomicPublisherIdempotency, replayAtomicPublisherIdempotency, withBlogIdempotency } from './blog-idempotency';
import { normalizeNewBlogPostInput, renderSafeMarkdown, transitionAllowed, validatePostInput, type BlogAction, type BlogStatus } from '@/lib/blog/contract';
import type { PublisherTokenActor } from './blog-publisher-token';

export function blogApiError(error: unknown): Response {
  const e = error instanceof BlogAccessError ? error : new BlogAccessError(503, 'BLOG_UNAVAILABLE', 'Blog operation unavailable.');
  return blogPrivateHeaders(Response.json({ error: { code: e.code, message: e.message } }, { status: e.status }));
}
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  try { return await request.json() as Record<string, unknown>; }
  catch { throw new BlogAccessError(400, 'INVALID_JSON', 'A JSON body is required.'); }
}
async function publisherRequestBytes(request: Request, maxBytes = 320_000): Promise<ArrayBuffer> {
  const reader = request.clone().body?.getReader();
  if (!reader) throw new BlogAccessError(400, 'INVALID_JSON', 'A JSON body is required.');
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      void reader.cancel();
      throw new BlogAccessError(413, 'PUBLISHER_BODY_TOO_LARGE', `Request body must be ${maxBytes} bytes or less.`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes.buffer;
}
function publisherJson(bytes: ArrayBuffer): Record<string, unknown> {
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
    return value as Record<string, unknown>;
  } catch { throw new BlogAccessError(400, 'INVALID_JSON', 'A JSON object body is required.'); }
}
async function audit(actor: string, action: string, resourceId: string | null, metadata: unknown = {}) {
  await env().DB.prepare('INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(id(), actor, action, 'post', resourceId, JSON.stringify(metadata), now()).run();
}
async function snapshot(postId: string, actor: string, action: string, summary: string, status: BlogStatus, target: string | null = null): Promise<string> {
  const post = await env().DB.prepare('SELECT * FROM blog_posts WHERE id=?').bind(postId).first();
  if (!post) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
  const revisionId = id();
  const parent = post.working_revision_id || post.published_revision_id || null;
  const data = { ...post, content_html: renderSafeMarkdown(String(post.content_source || '')) };
  await env().DB.prepare('INSERT INTO blog_revisions(id,post_id,parent_revision_id,snapshot_json,status,target_published_at,action,change_summary,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(revisionId, postId, parent, JSON.stringify(data), status, target, action, summary, actor, now()).run();
  return revisionId;
}

export async function adminList(request: Request): Promise<Response> {
  try {
    await requireBlog(request, 'view');
    const rows = await env().DB.prepare('SELECT id,title,slug,status,version,published_at,scheduled_at,updated_at FROM blog_posts ORDER BY updated_at DESC LIMIT 100').all();
    return blogPrivateHeaders(Response.json({ posts: rows.results || [] }));
  } catch (error) { return blogApiError(error); }
}
export async function adminCreate(request: Request): Promise<Response> {
  try {
    const { session } = await requireBlog(request, 'edit');
    requireBlogWrite(request, session, true);
    return await withBlogIdempotency(request, session.userId!, '/v1/admin/blog/posts', '', async () => {
      const input = await jsonBody(request);
      const errors = validatePostInput(input, false);
      if (errors.length) return blogPrivateHeaders(Response.json({ error: { code: 'VALIDATION_FAILED', fields: errors } }, { status: 400 }));
      const post = normalizeNewBlogPostInput(input);
      const postId = id(), revisionId = id(), auditId = id(), time = now();
      const snapshotData = {
        id: postId, ...post, status: 'draft', version: 1,
        created_by: session.userId, updated_by: session.userId, created_at: time, updated_at: time,
        content_html: renderSafeMarkdown(String(post.content_source || '')),
      };
      await env().DB.batch([
        env().DB.prepare("INSERT INTO blog_posts(id,title,slug,excerpt,content_source,category_id,tags_json,author_name,author_bio,cover_image_key,cover_image_alt,seo_title,meta_description,og_title,og_description,og_image_key,primary_query_intent,intent_conflict_checked_at,disclaimer,sources_json,related_post_ids_json,related_existing_routes_json,status,version,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'draft',1,?,?,?,?)")
          .bind(postId, post.title, post.slug, post.excerpt, post.content_source, post.category_id, post.tags_json, post.author_name, post.author_bio, post.cover_image_key, post.cover_image_alt, post.seo_title, post.meta_description, post.og_title, post.og_description, post.og_image_key, post.primary_query_intent, post.intent_conflict_checked_at, post.disclaimer, post.sources_json, post.related_post_ids_json, post.related_existing_routes_json, session.userId, session.userId, time, time),
        env().DB.prepare("INSERT INTO blog_revisions(id,post_id,parent_revision_id,snapshot_json,status,action,change_summary,created_by,created_at) VALUES(?,?,NULL,?,'draft','create','Initial draft',?,?)")
          .bind(revisionId, postId, JSON.stringify(snapshotData), session.userId, time),
        env().DB.prepare('UPDATE blog_posts SET working_revision_id=? WHERE id=?').bind(revisionId, postId),
        env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'create','post',?,'{}',?)")
          .bind(auditId, session.userId, postId, time),
      ]);
      return blogPrivateHeaders(Response.json({ id: postId, status: 'draft', version: 1 }, { status: 201 }));
    });
  } catch (error) { return blogApiError(error); }
}
export async function adminGet(request: Request, postId: string): Promise<Response> {
  try {
    await requireBlog(request, 'view');
    const row = await env().DB.prepare('SELECT * FROM blog_posts WHERE id=?').bind(postId).first();
    if (!row) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
    return blogPrivateHeaders(Response.json({ post: row }));
  } catch (error) { return blogApiError(error); }
}
export async function adminPatch(request: Request, postId: string): Promise<Response> {
  try {
    const { session } = await requireBlog(request, 'edit');
    requireBlogWrite(request, session);
    const expected = Number(request.headers.get('if-match'));
    if (!Number.isInteger(expected) || expected < 1) throw new BlogAccessError(400, 'IF_MATCH_REQUIRED', 'If-Match is required.');
    const input = await jsonBody(request), errors = validatePostInput(input, false);
    if (errors.length) return blogPrivateHeaders(Response.json({ error: { code: 'VALIDATION_FAILED', fields: errors } }, { status: 400 }));
    const current = await env().DB.prepare('SELECT * FROM blog_posts WHERE id=?').bind(postId).first();
    if (!current) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
    if (current.status === 'archived') throw new BlogAccessError(409, 'POST_ARCHIVED', 'Restore the archived post before editing.');
    if (Number(current.version) !== expected) throw new BlogAccessError(409, 'EDIT_CONFLICT', 'The post changed; reload before editing.');
    if (current.locked_slug && input.slug !== current.locked_slug) throw new BlogAccessError(409, 'SLUG_LOCKED', 'Published slugs cannot change.');
    const revisionId = await snapshot(postId, session.userId!, 'edit', 'Working draft before edit', 'draft');
    const result = await env().DB.prepare("UPDATE blog_posts SET title=?,slug=?,excerpt=?,content_source=?,category_id=?,tags_json=?,author_name=?,author_bio=?,cover_image_key=?,cover_image_alt=?,seo_title=?,meta_description=?,og_title=?,og_description=?,og_image_key=?,primary_query_intent=?,intent_conflict_checked_at=?,disclaimer=?,sources_json=?,related_post_ids_json=?,related_existing_routes_json=?,working_revision_id=?,working_status=CASE WHEN status='published' THEN 'draft' ELSE working_status END,version=version+1,updated_by=?,updated_at=? WHERE id=? AND version=?")
      .bind(input.title, input.slug, input.excerpt, input.content_source, input.category_id, JSON.stringify(input.tags || []), input.author_name || null, input.author_bio || null, input.cover_image_key || null, input.cover_image_alt || null, input.seo_title || null, input.meta_description || null, input.og_title || null, input.og_description || null, input.og_image_key || null, input.primary_query_intent || null, input.intent_conflict_checked_at || null, input.disclaimer || null, JSON.stringify(input.sources || []), JSON.stringify(input.related_post_ids || []), JSON.stringify(input.related_existing_routes || []), revisionId, session.userId, now(), postId, expected).run();
    if (!result.meta?.changes) throw new BlogAccessError(409, 'EDIT_CONFLICT', 'The post changed; reload before editing.');
    await audit(session.userId!, 'edit', postId);
    return blogPrivateHeaders(Response.json({ id: postId, version: expected + 1, working_revision_id: revisionId }));
  } catch (error) { return blogApiError(error); }
}

function actionFor(from: BlogStatus, target: BlogStatus): BlogAction {
  if (target === 'archived' || from === 'archived') return 'archive';
  if (target === 'published' || target === 'scheduled' || target === 'unpublished' || from === 'scheduled' || from === 'in_review' && target === 'draft') return 'publish';
  return 'submit';
}
export async function transition(request: Request, postId: string, target: BlogStatus): Promise<Response> {
  try {
    const initial = await requireBlog(request, 'view');
    requireBlogWrite(request, initial.session, true);
    return await withBlogIdempotency(request, initial.session.userId!, `/v1/admin/blog/posts/${postId}/${target}`, postId, async () => {
      const input = await jsonBody(request);
      const post = await env().DB.prepare('SELECT * FROM blog_posts WHERE id=?').bind(postId).first();
      if (!post) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
      const hasPublicRevision = Boolean(post.published_revision_id) && post.status === 'published';
      const logicalFrom = hasPublicRevision && post.working_status ? post.working_status as BlogStatus : post.status as BlogStatus;
      const action = actionFor(logicalFrom, target);
      if (!(await requireBlog(request, action)) || !transitionAllowed(logicalFrom, target, initial.roles)) throw new BlogAccessError(409, 'INVALID_TRANSITION', 'State transition is not allowed.');
      if (['published', 'scheduled'].includes(target)) {
        const errors = validatePostInput(post as Record<string, unknown>, true);
        if (errors.length) return blogPrivateHeaders(Response.json({ error: { code: 'PUBLISH_GATE_FAILED', fields: errors } }, { status: 422 }));
      }
      const scheduledAt = target === 'scheduled' ? String(input.scheduled_at || '') : null;
      if (target === 'scheduled' && (!scheduledAt || Number.isNaN(Date.parse(scheduledAt)) || new Date(scheduledAt) <= new Date())) throw new BlogAccessError(400, 'INVALID_SCHEDULE', 'scheduled_at must be in the future.');
      const revisionId = id();
      const time = now();
      const snapshotData = { ...post, content_html: renderSafeMarkdown(String(post.content_source || '')) };
      const parent = post.working_revision_id || post.published_revision_id || null;
      const revisionStatement = env().DB.prepare('INSERT INTO blog_revisions(id,post_id,parent_revision_id,snapshot_json,status,target_published_at,action,change_summary,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .bind(revisionId, postId, parent, JSON.stringify(snapshotData), target, scheduledAt, target, String(input.change_summary || target), initial.session.userId, time);
      let updateStatement;
      if (target === 'published') {
        updateStatement = env().DB.prepare("UPDATE blog_posts SET status='published',working_status=NULL,published_revision_id=?,working_revision_id=NULL,scheduled_revision_id=NULL,scheduled_at=NULL,locked_slug=COALESCE(locked_slug,slug),published_at=COALESCE(published_at,?),republished_at=CASE WHEN published_at IS NULL THEN NULL ELSE ? END,reviewed_by=?,version=version+1,updated_at=? WHERE id=?")
          .bind(revisionId, time, time, initial.session.userId, time, postId);
      } else if (target === 'scheduled') {
        updateStatement = env().DB.prepare("UPDATE blog_posts SET status=?,working_status=?,scheduled_revision_id=?,scheduled_at=?,schedule_attempts=0,reviewed_by=?,version=version+1,updated_at=? WHERE id=?")
          .bind(hasPublicRevision ? 'published' : 'scheduled', hasPublicRevision ? 'scheduled' : null, revisionId, scheduledAt, initial.session.userId, time, postId);
      } else if (hasPublicRevision && ['draft', 'in_review'].includes(target)) {
        updateStatement = env().DB.prepare("UPDATE blog_posts SET working_status=?,scheduled_revision_id=NULL,scheduled_at=NULL,version=version+1,updated_at=? WHERE id=?")
          .bind(target, time, postId);
      } else {
        updateStatement = env().DB.prepare("UPDATE blog_posts SET status=?,scheduled_revision_id=CASE WHEN ?='draft' THEN NULL ELSE scheduled_revision_id END,scheduled_at=CASE WHEN ?='draft' THEN NULL ELSE scheduled_at END,unpublished_at=CASE WHEN ?='unpublished' THEN ? ELSE unpublished_at END,unpublished_by=CASE WHEN ?='unpublished' THEN ? ELSE unpublished_by END,version=version+1,updated_at=? WHERE id=?")
          .bind(target, target, target, target, time, target, initial.session.userId, time, postId);
      }
      await env().DB.batch([
        revisionStatement,
        updateStatement,
        env().DB.prepare('INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)')
          .bind(id(), initial.session.userId, target, 'post', postId, JSON.stringify({ revisionId }), time),
      ]);
      return blogPrivateHeaders(Response.json({ id: postId, status: target, revision_id: revisionId }));
    });
  } catch (error) { return blogApiError(error); }
}
export async function revisions(request: Request, postId: string): Promise<Response> {
  try {
    const { session, roles } = await requireBlog(request, 'view');
    if (roles.length === 1 && roles[0] === 'editor') {
      const participated = await env().DB.prepare('SELECT id FROM blog_revisions WHERE post_id=? AND created_by=? LIMIT 1').bind(postId, session.userId).first();
      if (!participated) throw new BlogAccessError(403, 'REVISION_ACCESS_DENIED', 'Editors may only view revisions for posts they participated in.');
    }
    const rows = await env().DB.prepare('SELECT id,parent_revision_id,status,target_published_at,action,change_summary,created_by,created_at FROM blog_revisions WHERE post_id=? ORDER BY created_at DESC').bind(postId).all();
    return blogPrivateHeaders(Response.json({ revisions: rows.results || [] }));
  } catch (error) { return blogApiError(error); }
}
export async function restore(request: Request, postId: string, revisionId: string): Promise<Response> {
  try {
    const { session } = await requireBlog(request, 'restore');
    requireBlogWrite(request, session, true);
    return await withBlogIdempotency(request, session.userId!, `/v1/admin/blog/posts/${postId}/revisions/${revisionId}/restore`, postId, async () => {
      const revision = await env().DB.prepare('SELECT snapshot_json FROM blog_revisions WHERE id=? AND post_id=?').bind(revisionId, postId).first();
      if (!revision) throw new BlogAccessError(404, 'REVISION_NOT_FOUND', 'Revision not found.');
      let snapshotData: Record<string, unknown>;
      try { snapshotData = JSON.parse(String(revision.snapshot_json)) as Record<string, unknown>; }
      catch { throw new BlogAccessError(409, 'REVISION_INVALID', 'Revision snapshot is invalid.'); }
      const restored = id();
      const restoredAt = now();
      await env().DB.batch([
        env().DB.prepare("INSERT INTO blog_revisions(id,post_id,parent_revision_id,snapshot_json,status,action,change_summary,created_by,created_at) VALUES(?,?,?,?,'draft','restore','Restored as a new working draft',?,?)")
          .bind(restored, postId, revisionId, revision.snapshot_json, session.userId, restoredAt),
        env().DB.prepare("UPDATE blog_posts SET title=?,excerpt=?,content_source=?,category_id=?,tags_json=?,author_name=?,author_bio=?,cover_image_key=?,cover_image_alt=?,seo_title=?,meta_description=?,og_title=?,og_description=?,og_image_key=?,primary_query_intent=?,intent_conflict_checked_at=?,disclaimer=?,sources_json=?,related_post_ids_json=?,related_existing_routes_json=?,working_revision_id=?,status=CASE WHEN status IN ('archived','unpublished') THEN 'draft' ELSE status END,working_status=CASE WHEN status='published' THEN 'draft' ELSE NULL END,scheduled_revision_id=NULL,scheduled_at=NULL,version=version+1,updated_by=?,updated_at=? WHERE id=?")
          .bind(snapshotData.title, snapshotData.excerpt, snapshotData.content_source, snapshotData.category_id, snapshotData.tags_json || '[]', snapshotData.author_name || null, snapshotData.author_bio || null, snapshotData.cover_image_key || null, snapshotData.cover_image_alt || null, snapshotData.seo_title || null, snapshotData.meta_description || null, snapshotData.og_title || null, snapshotData.og_description || null, snapshotData.og_image_key || null, snapshotData.primary_query_intent || null, snapshotData.intent_conflict_checked_at || null, snapshotData.disclaimer || null, snapshotData.sources_json || '[]', snapshotData.related_post_ids_json || '[]', snapshotData.related_existing_routes_json || '[]', restored, session.userId, restoredAt, postId),
        env().DB.prepare('INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)')
          .bind(id(), session.userId, 'restore', 'post', postId, JSON.stringify({ from: revisionId, to: restored }), restoredAt),
      ]);
      return blogPrivateHeaders(Response.json({ id: postId, status: 'draft', working_revision_id: restored }));
    });
  } catch (error) { return blogApiError(error); }
}

// Machine publishers reuse the same validation, revisions, idempotency, and public-state
// invariants as the interactive CMS, while persistence remains attributed to the Admin
// who issued the token because existing post/revision actor columns reference users.
export async function listPostsForToken(actor: PublisherTokenActor): Promise<Response> {
  const rows = await env().DB.prepare("SELECT p.id,p.title,p.slug,p.status,p.version,p.published_at,p.updated_at FROM blog_posts p INNER JOIN blog_publisher_post_owners o ON o.post_id=p.id WHERE o.token_id=? ORDER BY p.updated_at DESC LIMIT 100").bind(actor.tokenId).all();
  await audit(actor.persistenceUserId, 'publisher_token_list_posts', null, { publisher_token_id: actor.tokenId, publisher_label: actor.label, result: 'success' });
  return blogPrivateHeaders(Response.json({ posts: rows.results || [] }));
}

export async function getPostForActor(_request: Request, postId: string, actor: PublisherTokenActor): Promise<Response> {
  const row = await env().DB.prepare('SELECT id,title,slug,excerpt,content_source,category_id,tags_json,author_name,author_bio,cover_image_key,cover_image_alt,seo_title,meta_description,og_title,og_description,og_image_key,primary_query_intent,intent_conflict_checked_at,disclaimer,sources_json,related_post_ids_json,related_existing_routes_json,status,version,published_at,updated_at FROM blog_posts WHERE id=?').bind(postId).first();
  if (!row) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
  await audit(actor.persistenceUserId, 'publisher_token_get_post', postId, { publisher_token_id: actor.tokenId, publisher_label: actor.label, result: 'success' });
  return blogPrivateHeaders(Response.json({ post: row }));
}

export function publisherTransitionAllowed(from: BlogStatus, target: 'published' | 'unpublished'): boolean {
  return transitionAllowed(from, target, ['publisher']) || (from === 'unpublished' && target === 'published');
}

export async function createPostForActor(request: Request, actor: PublisherTokenActor, endpoint: string): Promise<Response> {
  const requestBytes = await publisherRequestBytes(request);
  const prepared = await prepareAtomicPublisherIdempotency(request, `publisher-token:${actor.tokenId}`, endpoint, '', requestBytes);
  if (prepared.replay) return prepared.replay;
  const claim = prepared.claim!;
  const input = publisherJson(requestBytes);
  const errors = validatePostInput(input, false);
  if (errors.length) return blogPrivateHeaders(Response.json({ error: { code: 'VALIDATION_FAILED', fields: errors } }, { status: 400 }));
  const post = normalizeNewBlogPostInput(input);
  const postId = id(), revisionId = id(), auditId = id(), time = now();
  const responseJson = JSON.stringify({ id: postId, status: 'draft', version: 1 });
  const snapshotData = { id: postId, ...post, status: 'draft', version: 1, created_by: actor.persistenceUserId, updated_by: actor.persistenceUserId, created_at: time, updated_at: time, content_html: renderSafeMarkdown(String(post.content_source || '')) };
  try {
    await env().DB.batch([
      env().DB.prepare("INSERT INTO blog_posts(id,title,slug,excerpt,content_source,category_id,tags_json,author_name,author_bio,cover_image_key,cover_image_alt,seo_title,meta_description,og_title,og_description,og_image_key,primary_query_intent,intent_conflict_checked_at,disclaimer,sources_json,related_post_ids_json,related_existing_routes_json,status,version,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'draft',1,?,?,?,?)")
        .bind(postId, post.title, post.slug, post.excerpt, post.content_source, post.category_id, post.tags_json, post.author_name, post.author_bio, post.cover_image_key, post.cover_image_alt, post.seo_title, post.meta_description, post.og_title, post.og_description, post.og_image_key, post.primary_query_intent, post.intent_conflict_checked_at, post.disclaimer, post.sources_json, post.related_post_ids_json, post.related_existing_routes_json, actor.persistenceUserId, actor.persistenceUserId, time, time),
      env().DB.prepare("INSERT INTO blog_revisions(id,post_id,parent_revision_id,snapshot_json,status,action,change_summary,created_by,created_at) VALUES(?,?,NULL,?,'draft','create','Initial token draft',?,?)").bind(revisionId, postId, JSON.stringify(snapshotData), actor.persistenceUserId, time),
      env().DB.prepare('UPDATE blog_posts SET working_revision_id=? WHERE id=?').bind(revisionId, postId),
      env().DB.prepare('INSERT INTO blog_publisher_post_owners(token_id,post_id,created_at) VALUES(?,?,?)').bind(actor.tokenId, postId, time),
      env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'publisher_token_create_post','post',?,?,?)").bind(auditId, actor.persistenceUserId, postId, JSON.stringify({ publisher_token_id: actor.tokenId, publisher_label: actor.label, result: 'success' }), time),
      atomicPublisherIdempotencyStatement(claim, 201, responseJson),
    ]);
  } catch (error) {
    const replay = await replayAtomicPublisherIdempotency(claim);
    if (replay) return replay;
    let conflict: Record<string, unknown> | null = null;
    try {
      conflict = await env().DB.prepare('SELECT slug,seo_title FROM blog_posts WHERE slug=? OR (? IS NOT NULL AND seo_title=? COLLATE NOCASE) LIMIT 1')
        .bind(post.slug, post.seo_title, post.seo_title).first();
    } catch { /* Preserve the original write failure when conflict lookup is unavailable. */ }
    if (conflict?.slug === post.slug) throw new BlogAccessError(409, 'POST_SLUG_CONFLICT', 'A post already uses this slug.');
    if (post.seo_title && String(conflict?.seo_title || '').toLocaleLowerCase() === String(post.seo_title).toLocaleLowerCase()) {
      throw new BlogAccessError(409, 'POST_SEO_TITLE_CONFLICT', 'A post already uses this SEO title.');
    }
    throw error;
  }
  return blogPrivateHeaders(new Response(responseJson, { status: 201, headers: { 'Content-Type': 'application/json' } }));
}

export async function patchPostForActor(request: Request, postId: string, actor: PublisherTokenActor): Promise<Response> {
  const expected = Number(request.headers.get('if-match'));
  if (!Number.isInteger(expected) || expected < 1) throw new BlogAccessError(400, 'IF_MATCH_REQUIRED', 'If-Match is required.');
  const input = publisherJson(await publisherRequestBytes(request)), errors = validatePostInput(input, false);
  if (errors.length) return blogPrivateHeaders(Response.json({ error: { code: 'VALIDATION_FAILED', fields: errors } }, { status: 400 }));
  const current = await env().DB.prepare('SELECT * FROM blog_posts WHERE id=?').bind(postId).first();
  if (!current) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
  if (current.status === 'archived') throw new BlogAccessError(409, 'POST_ARCHIVED', 'Archived posts cannot be edited by a Publisher token.');
  if (Number(current.version) !== expected) throw new BlogAccessError(409, 'EDIT_CONFLICT', 'The post changed; reload before editing.');
  if (current.locked_slug && input.slug !== current.locked_slug) throw new BlogAccessError(409, 'SLUG_LOCKED', 'Published slugs cannot change.');
  const revisionId = id(), guardId = id(), time = now();
  const snapshotData = { ...current, content_html: renderSafeMarkdown(String(current.content_source || '')) };
  try {
    await env().DB.batch([
      env().DB.prepare("INSERT INTO blog_publisher_operation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM blog_posts WHERE id=? AND version=? AND status!='archived' AND (locked_slug IS NULL OR locked_slug=?)) THEN 1 ELSE 0 END").bind(guardId, postId, expected, input.slug),
      env().DB.prepare("INSERT INTO blog_revisions(id,post_id,parent_revision_id,snapshot_json,status,action,change_summary,created_by,created_at) VALUES(?,?,?,?, 'draft','edit',?,?,?)").bind(revisionId, postId, current.working_revision_id || current.published_revision_id || null, JSON.stringify(snapshotData), `Token edit by ${actor.label}`, actor.persistenceUserId, time),
      env().DB.prepare("UPDATE blog_posts SET title=?,slug=?,excerpt=?,content_source=?,category_id=?,tags_json=?,author_name=?,author_bio=?,cover_image_key=?,cover_image_alt=?,seo_title=?,meta_description=?,og_title=?,og_description=?,og_image_key=?,primary_query_intent=?,intent_conflict_checked_at=?,disclaimer=?,sources_json=?,related_post_ids_json=?,related_existing_routes_json=?,working_revision_id=?,working_status=CASE WHEN status='published' THEN 'draft' ELSE working_status END,version=version+1,updated_by=?,updated_at=? WHERE id=? AND version=?")
        .bind(input.title, input.slug, input.excerpt, input.content_source, input.category_id, JSON.stringify(input.tags || []), input.author_name || null, input.author_bio || null, input.cover_image_key || null, input.cover_image_alt || null, input.seo_title || null, input.meta_description || null, input.og_title || null, input.og_description || null, input.og_image_key || null, input.primary_query_intent || null, input.intent_conflict_checked_at || null, input.disclaimer || null, JSON.stringify(input.sources || []), JSON.stringify(input.related_post_ids || []), JSON.stringify(input.related_existing_routes || []), revisionId, actor.persistenceUserId, time, postId, expected),
      env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'publisher_token_edit','post',?,?,?)").bind(id(), actor.persistenceUserId, postId, JSON.stringify({ publisher_token_id: actor.tokenId, publisher_label: actor.label, result: 'success' }), time),
      env().DB.prepare('DELETE FROM blog_publisher_operation_guards WHERE id=?').bind(guardId),
    ]);
  } catch (error) {
    const latest = await env().DB.prepare('SELECT version,status,locked_slug FROM blog_posts WHERE id=?').bind(postId).first();
    if (!latest) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
    if (latest.status === 'archived') throw new BlogAccessError(409, 'POST_ARCHIVED', 'Archived posts cannot be edited by a Publisher token.');
    if (Number(latest.version) !== expected) throw new BlogAccessError(409, 'EDIT_CONFLICT', 'The post changed; reload before editing.');
    if (latest.locked_slug && input.slug !== latest.locked_slug) throw new BlogAccessError(409, 'SLUG_LOCKED', 'Published slugs cannot change.');
    throw error;
  }
  return blogPrivateHeaders(Response.json({ id: postId, version: expected + 1, working_revision_id: revisionId }));
}

export async function transitionPostForActor(request: Request, postId: string, target: 'published' | 'unpublished', actor: PublisherTokenActor, endpoint: string): Promise<Response> {
  const expectedVersion = Number(request.headers.get('if-match'));
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new BlogAccessError(400, 'IF_MATCH_REQUIRED', 'If-Match is required.');
  const requestBytes = await publisherRequestBytes(request, 10_000);
  const prepared = await prepareAtomicPublisherIdempotency(request, `publisher-token:${actor.tokenId}`, endpoint, postId, requestBytes);
  if (prepared.replay) return prepared.replay;
  const claim = prepared.claim!;
  const input = publisherJson(requestBytes);
  const post = await env().DB.prepare('SELECT * FROM blog_posts WHERE id=?').bind(postId).first();
  if (!post) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
  if (Number(post.version) !== expectedVersion) throw new BlogAccessError(409, 'EDIT_CONFLICT', 'The post changed; reload before publishing.');
  const hasPublicRevision = Boolean(post.published_revision_id) && post.status === 'published';
  const logicalFrom = hasPublicRevision && post.working_status ? post.working_status as BlogStatus : post.status as BlogStatus;
  if (!publisherTransitionAllowed(logicalFrom, target)) throw new BlogAccessError(409, 'INVALID_TRANSITION', 'State transition is not allowed.');
  if (target === 'published') {
    const errors = validatePostInput(post as Record<string, unknown>, true);
    if (errors.length) return blogPrivateHeaders(Response.json({ error: { code: 'PUBLISH_GATE_FAILED', fields: errors } }, { status: 422 }));
  }
  const revisionId = id(), guardId = id(), time = now();
  const responseJson = JSON.stringify({ id: postId, status: target, revision_id: revisionId });
  const snapshotData = { ...post, content_html: renderSafeMarkdown(String(post.content_source || '')) };
  const parent = post.working_revision_id || post.published_revision_id || null;
  const revisionStatement = env().DB.prepare('INSERT INTO blog_revisions(id,post_id,parent_revision_id,snapshot_json,status,action,change_summary,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(revisionId, postId, parent, JSON.stringify(snapshotData), target, target, String(input.change_summary || target), actor.persistenceUserId, time);
  const updateStatement = target === 'published'
    ? env().DB.prepare("UPDATE blog_posts SET status='published',working_status=NULL,published_revision_id=?,working_revision_id=NULL,scheduled_revision_id=NULL,scheduled_at=NULL,locked_slug=COALESCE(locked_slug,slug),published_at=COALESCE(published_at,?),republished_at=CASE WHEN published_at IS NULL THEN NULL ELSE ? END,reviewed_by=?,version=version+1,updated_at=? WHERE id=? AND version=?").bind(revisionId, time, time, actor.persistenceUserId, time, postId, expectedVersion)
    : env().DB.prepare("UPDATE blog_posts SET status='unpublished',working_status=NULL,scheduled_revision_id=NULL,scheduled_at=NULL,unpublished_at=?,unpublished_by=?,version=version+1,updated_at=? WHERE id=? AND version=?").bind(time, actor.persistenceUserId, time, postId, expectedVersion);
  try {
    await env().DB.batch([
      env().DB.prepare('INSERT INTO blog_publisher_operation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM blog_posts WHERE id=? AND version=?) THEN 1 ELSE 0 END').bind(guardId, postId, expectedVersion),
      revisionStatement,
      updateStatement,
      env().DB.prepare('INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,?,?,?,?,?)').bind(id(), actor.persistenceUserId, `publisher_token_${target}`, 'post', postId, JSON.stringify({ revisionId, publisher_token_id: actor.tokenId, publisher_label: actor.label, result: 'success' }), time),
      atomicPublisherIdempotencyStatement(claim, 200, responseJson),
      env().DB.prepare('DELETE FROM blog_publisher_operation_guards WHERE id=?').bind(guardId),
    ]);
  } catch (error) {
    const replay = await replayAtomicPublisherIdempotency(claim);
    if (replay) return replay;
    const latest = await env().DB.prepare('SELECT version FROM blog_posts WHERE id=?').bind(postId).first();
    if (!latest) throw new BlogAccessError(404, 'POST_NOT_FOUND', 'Post not found.');
    if (Number(latest.version) !== expectedVersion) throw new BlogAccessError(409, 'EDIT_CONFLICT', 'The post changed; reload before publishing.');
    throw error;
  }
  return blogPrivateHeaders(new Response(responseJson, { status: 200, headers: { 'Content-Type': 'application/json' } }));
}
