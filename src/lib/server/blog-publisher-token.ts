import { isBlogEnabled } from '@/lib/blog/contract';
import { env } from './env';
import { BlogAccessError, blogPrivateHeaders, requireBlog, requireBlogWrite } from './blog-auth';

export const PUBLISHER_SCOPES = [
  'posts:read-own',
  'posts:create',
  'posts:update-own',
  'posts:publish-own',
  'posts:unpublish-own',
  'media:upload',
] as const;
export type PublisherScope = typeof PUBLISHER_SCOPES[number];
export type PublisherTokenActor = {
  tokenId: string;
  label: string;
  persistenceUserId: string;
  scopes: PublisherScope[];
};

const now = () => new Date().toISOString();
const sha256 = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};
function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      output += alphabet[(buffer >>> bits) & 63];
    }
  }
  if (bits) output += alphabet[(buffer << (6 - bits)) & 63];
  return output;
}
function parseScopes(value: unknown): PublisherScope[] {
  try {
    const parsed = JSON.parse(String(value || '[]')) as string[];
    return parsed.filter((scope): scope is PublisherScope => PUBLISHER_SCOPES.includes(scope as PublisherScope));
  } catch { return []; }
}
function tokenError(error: unknown): Response {
  const value = error instanceof BlogAccessError ? error : new BlogAccessError(503, 'BLOG_UNAVAILABLE', 'Blog token operation unavailable.');
  return blogPrivateHeaders(Response.json({ error: { code: value.code, message: value.message } }, { status: value.status }));
}
async function admin(request: Request) {
  const result = await requireBlog(request, 'manage_access');
  requireBlogWrite(request, result.session);
  return result.session.userId!;
}
function serialize(row: Record<string, unknown>) {
  return {
    id: String(row.id), label: String(row.label), token_prefix: String(row.token_prefix), status: String(row.status),
    scopes: parseScopes(row.scopes_json), created_at: row.created_at, expires_at: row.expires_at,
    last_used_at: row.last_used_at || null, revoked_at: row.revoked_at || null,
    rotated_from_id: row.rotated_from_id || null,
  };
}
async function issue(createdBy: string, label: string, rotatedFromId: string | null = null) {
  const token = `aict_pub_${randomSecret()}`;
  const tokenId = crypto.randomUUID();
  const createdAt = now();
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
  const hash = await sha256(token);
  const prefix = token.slice(0, 21);
  const scopesJson = JSON.stringify(PUBLISHER_SCOPES);
  await env().DB.batch([
    env().DB.prepare("INSERT INTO blog_publisher_tokens(id,label,token_prefix,token_hash,status,scopes_json,created_by,created_at,expires_at,last_used_at,revoked_by,revoked_at,rotated_from_id) VALUES(?,?,?,?,'active',?,?,?,?,NULL,NULL,NULL,?)")
      .bind(tokenId, label, prefix, hash, scopesJson, createdBy, createdAt, expiresAt, rotatedFromId),
    env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'publisher_token_create','publisher_token',?,?,?)")
      .bind(crypto.randomUUID(), createdBy, tokenId, JSON.stringify({ label, scopes: PUBLISHER_SCOPES, rotated_from_id: rotatedFromId }), createdAt),
  ]);
  return { token, token_record: serialize({ id: tokenId, label, token_prefix: prefix, status: 'active', scopes_json: scopesJson, created_at: createdAt, expires_at: expiresAt, rotated_from_id: rotatedFromId }) };
}

export async function tokenList(request: Request): Promise<Response> {
  try {
    await requireBlog(request, 'manage_access');
    const rows = await env().DB.prepare('SELECT id,label,token_prefix,status,scopes_json,created_at,expires_at,last_used_at,revoked_at,rotated_from_id FROM blog_publisher_tokens ORDER BY created_at DESC').all();
    return blogPrivateHeaders(Response.json({ tokens: (rows.results || []).map((row: Record<string, unknown>) => serialize(row)) }));
  } catch (error) { return tokenError(error); }
}
export async function tokenCreate(request: Request): Promise<Response> {
  try {
    const createdBy = await admin(request);
    const input = await request.json().catch(() => null) as { label?: string } | null;
    const label = input?.label?.trim() || '';
    if (!label || [...label].length > 80) throw new BlogAccessError(400, 'INVALID_TOKEN_LABEL', 'Token name must contain 1-80 characters.');
    return blogPrivateHeaders(Response.json(await issue(createdBy, label), { status: 201 }));
  } catch (error) { return tokenError(error); }
}
export async function tokenRevoke(request: Request, tokenId: string): Promise<Response> {
  try {
    const revokedBy = await admin(request);
    const current = await env().DB.prepare("SELECT id FROM blog_publisher_tokens WHERE id=? AND status='active'").bind(tokenId).first();
    if (!current) throw new BlogAccessError(404, 'TOKEN_NOT_FOUND', 'Active token not found.');
    const time = now(), guardId = crypto.randomUUID();
    try {
      await env().DB.batch([
        env().DB.prepare("INSERT INTO blog_publisher_operation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM blog_publisher_tokens WHERE id=? AND status='active') THEN 1 ELSE 0 END").bind(guardId, tokenId),
        env().DB.prepare("UPDATE blog_publisher_tokens SET status='revoked',revoked_by=?,revoked_at=? WHERE id=? AND status='active'").bind(revokedBy, time, tokenId),
        env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'publisher_token_revoke','publisher_token',?,?,?)").bind(crypto.randomUUID(), revokedBy, tokenId, JSON.stringify({ result: 'success' }), time),
        env().DB.prepare('DELETE FROM blog_publisher_operation_guards WHERE id=?').bind(guardId),
      ]);
    } catch (error) {
      const active = await env().DB.prepare("SELECT id FROM blog_publisher_tokens WHERE id=? AND status='active'").bind(tokenId).first();
      if (!active) throw new BlogAccessError(404, 'TOKEN_NOT_FOUND', 'Active token not found.');
      throw error;
    }
    return blogPrivateHeaders(Response.json({ id: tokenId, status: 'revoked' }));
  } catch (error) { return tokenError(error); }
}
export async function tokenRotate(request: Request, tokenId: string): Promise<Response> {
  try {
    const createdBy = await admin(request);
    const current = await env().DB.prepare("SELECT id,label,status FROM blog_publisher_tokens WHERE id=? AND status='active'").bind(tokenId).first();
    if (!current) throw new BlogAccessError(404, 'TOKEN_NOT_FOUND', 'Active token not found.');
    const token = `aict_pub_${randomSecret()}`;
    const replacementId = crypto.randomUUID();
    const time = now();
    const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    const hash = await sha256(token);
    const prefix = token.slice(0, 21);
    const scopesJson = JSON.stringify(PUBLISHER_SCOPES);
    const guardId = crypto.randomUUID();
    try {
      await env().DB.batch([
        env().DB.prepare("INSERT INTO blog_publisher_operation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM blog_publisher_tokens WHERE id=? AND status='active') THEN 1 ELSE 0 END").bind(guardId, tokenId),
        env().DB.prepare("UPDATE blog_publisher_tokens SET status='revoked',revoked_by=?,revoked_at=? WHERE id=? AND status='active'").bind(createdBy, time, tokenId),
        env().DB.prepare("INSERT INTO blog_publisher_tokens(id,label,token_prefix,token_hash,status,scopes_json,created_by,created_at,expires_at,last_used_at,revoked_by,revoked_at,rotated_from_id) VALUES(?,?,?,?,'active',?,?,?,?,NULL,NULL,NULL,?)")
          .bind(replacementId, String(current.label), prefix, hash, scopesJson, createdBy, time, expiresAt, tokenId),
        env().DB.prepare('UPDATE blog_publisher_post_owners SET token_id=? WHERE token_id=?').bind(replacementId, tokenId),
        env().DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'publisher_token_rotate','publisher_token',?,?,?)")
          .bind(crypto.randomUUID(), createdBy, replacementId, JSON.stringify({ label: String(current.label), rotated_from_id: tokenId, result: 'success' }), time),
        env().DB.prepare('DELETE FROM blog_publisher_operation_guards WHERE id=?').bind(guardId),
      ]);
    } catch (error) {
      const active = await env().DB.prepare("SELECT id FROM blog_publisher_tokens WHERE id=? AND status='active'").bind(tokenId).first();
      if (!active) throw new BlogAccessError(404, 'TOKEN_NOT_FOUND', 'Active token not found.');
      throw error;
    }
    return blogPrivateHeaders(Response.json({
      token,
      token_record: serialize({ id: replacementId, label: String(current.label), token_prefix: prefix, status: 'active', scopes_json: scopesJson, created_at: time, expires_at: expiresAt, rotated_from_id: tokenId }),
    }, { status: 201 }));
  } catch (error) { return tokenError(error); }
}

export async function requirePublisherToken(request: Request): Promise<PublisherTokenActor> {
  if (!isBlogEnabled(env().BLOG_ENABLED)) throw new BlogAccessError(404, 'BLOG_DISABLED', 'Not found.');
  const authorization = request.headers.get('authorization') || '';
  if (!authorization.startsWith('Bearer ')) throw new BlogAccessError(401, 'PUBLISHER_TOKEN_REQUIRED', 'Publisher token required.');
  const plaintext = authorization.slice(7).trim();
  if (!/^aict_pub_[A-Za-z0-9_-]{10,}$/.test(plaintext)) throw new BlogAccessError(401, 'PUBLISHER_TOKEN_INVALID', 'Publisher token invalid.');
  const row = await env().DB.prepare("SELECT id,label,status,scopes_json,created_by,expires_at FROM blog_publisher_tokens WHERE token_hash=? AND status='active' LIMIT 1")
    .bind(await sha256(plaintext)).first();
  if (!row || Date.parse(String(row.expires_at)) <= Date.now()) throw new BlogAccessError(401, 'PUBLISHER_TOKEN_INVALID', 'Publisher token invalid or expired.');
  const windowStart = new Date(Math.floor(Date.now() / 600000) * 600000).toISOString();
  await env().DB.prepare('INSERT INTO blog_publisher_rate_limits(token_id,window_start,request_count) VALUES(?,?,1) ON CONFLICT(token_id,window_start) DO UPDATE SET request_count=request_count+1')
    .bind(row.id, windowStart).run();
  const usage = await env().DB.prepare('SELECT request_count FROM blog_publisher_rate_limits WHERE token_id=? AND window_start=?').bind(row.id, windowStart).first();
  if (Number(usage?.request_count || 0) > 60) throw new BlogAccessError(429, 'PUBLISHER_RATE_LIMITED', 'Publisher request limit exceeded.');
  await env().DB.prepare('UPDATE blog_publisher_tokens SET last_used_at=? WHERE id=?').bind(now(), row.id).run();
  return { tokenId: String(row.id), label: String(row.label), persistenceUserId: String(row.created_by), scopes: parseScopes(row.scopes_json) };
}
export function requirePublisherScope(actor: PublisherTokenActor, scope: PublisherScope): void {
  if (!actor.scopes.includes(scope)) throw new BlogAccessError(403, 'PUBLISHER_SCOPE_REQUIRED', 'Publisher scope required.');
}
export async function publisherOwnsPost(actor: PublisherTokenActor, postId: string): Promise<boolean> {
  return Boolean(await env().DB.prepare('SELECT post_id FROM blog_publisher_post_owners WHERE token_id=? AND post_id=? LIMIT 1').bind(actor.tokenId, postId).first());
}
