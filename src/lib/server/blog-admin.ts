import { env } from './env';
import { BlogAccessError, blogPrivateHeaders, requireBlog, requireBlogWrite } from './blog-auth';
import { withBlogIdempotency } from './blog-idempotency';
import { normalizeNewBlogPostInput, renderSafeMarkdown, transitionAllowed, validatePostInput, type BlogAction, type BlogStatus } from '@/lib/blog/contract';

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
