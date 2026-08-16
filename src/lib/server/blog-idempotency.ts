import { env } from './env';
import { BlogAccessError, blogPrivateHeaders } from './blog-auth';

const sha256 = async (value: ArrayBuffer | string): Promise<string> => {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

export type AtomicPublisherIdempotency = {
  actorUserId: string; endpoint: string; resourceId: string; key: string; requestHash: string; createdAt: string;
};
function replayResponse(existing: Record<string, unknown>): Response {
  return blogPrivateHeaders(new Response(String(existing.response_json), {
    status: Number(existing.response_status), headers: { 'Content-Type': 'application/json' },
  }));
}
export async function prepareAtomicPublisherIdempotency(request: Request, actorUserId: string, endpoint: string, resourceId: string, requestBytes: ArrayBuffer): Promise<{ claim?: AtomicPublisherIdempotency; replay?: Response }> {
  const key = request.headers.get('idempotency-key');
  if (!key || key.length > 120) throw new BlogAccessError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key is required.');
  const requestHash = await sha256(requestBytes);
  const existing = await env().DB.prepare('SELECT request_hash,response_status,response_json FROM blog_idempotency_keys WHERE actor_user_id=? AND endpoint=? AND resource_id=? AND key=?')
    .bind(actorUserId, endpoint, resourceId, key).first();
  if (existing) {
    if (existing.request_hash !== requestHash) throw new BlogAccessError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key was used with a different request.');
    if (Number(existing.response_status) <= 0) throw new BlogAccessError(409, 'IDEMPOTENCY_IN_PROGRESS', 'The original request is still processing.');
    return { replay: replayResponse(existing as Record<string, unknown>) };
  }
  return { claim: { actorUserId, endpoint, resourceId, key, requestHash, createdAt: new Date().toISOString() } };
}
export function atomicPublisherIdempotencyStatement(claim: AtomicPublisherIdempotency, status: number, responseJson: string) {
  return env().DB.prepare('INSERT INTO blog_idempotency_keys(actor_user_id,endpoint,resource_id,key,request_hash,response_status,response_json,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(claim.actorUserId, claim.endpoint, claim.resourceId, claim.key, claim.requestHash, status, responseJson, claim.createdAt);
}
export async function replayAtomicPublisherIdempotency(claim: AtomicPublisherIdempotency): Promise<Response | null> {
  const existing = await env().DB.prepare('SELECT request_hash,response_status,response_json FROM blog_idempotency_keys WHERE actor_user_id=? AND endpoint=? AND resource_id=? AND key=?')
    .bind(claim.actorUserId, claim.endpoint, claim.resourceId, claim.key).first();
  if (!existing) return null;
  if (existing.request_hash !== claim.requestHash) throw new BlogAccessError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key was used with a different request.');
  return Number(existing.response_status) > 0 ? replayResponse(existing as Record<string, unknown>) : null;
}

/**
 * Implements the frozen Blog idempotency scope: actor + endpoint + resource + key.
 * The row is claimed before side effects. Replays return the original JSON response;
 * a key reused with another payload is rejected, and failed attempts release the claim.
 */
export async function withBlogIdempotency(
  request: Request,
  actorUserId: string,
  endpoint: string,
  resourceId: string,
  run: () => Promise<Response>,
  requestBytes?: ArrayBuffer,
): Promise<Response> {
  const key = request.headers.get('idempotency-key');
  if (!key || key.length > 120) throw new BlogAccessError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key is required.');
  const hash = await sha256(requestBytes ?? await request.clone().arrayBuffer());
  const database = env().DB;
  const existing = await database.prepare('SELECT request_hash,response_status,response_json FROM blog_idempotency_keys WHERE actor_user_id=? AND endpoint=? AND resource_id=? AND key=?')
    .bind(actorUserId, endpoint, resourceId, key).first();
  if (existing) {
    if (existing.request_hash !== hash) throw new BlogAccessError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key was used with a different request.');
    if (Number(existing.response_status) === 0) throw new BlogAccessError(409, 'IDEMPOTENCY_IN_PROGRESS', 'The original request is still processing.');
    return blogPrivateHeaders(new Response(String(existing.response_json), {
      status: Number(existing.response_status), headers: { 'Content-Type': 'application/json' },
    }));
  }
  const claim = await database.prepare("INSERT OR IGNORE INTO blog_idempotency_keys(actor_user_id,endpoint,resource_id,key,request_hash,response_status,response_json,created_at) VALUES(?,?,?,?,?,0,'',?)")
    .bind(actorUserId, endpoint, resourceId, key, hash, new Date().toISOString()).run();
  if (!claim.meta?.changes) return withBlogIdempotency(request, actorUserId, endpoint, resourceId, run, requestBytes);
  try {
    const response = await run();
    const responseJson = await response.clone().text();
    await database.prepare('UPDATE blog_idempotency_keys SET response_status=?,response_json=? WHERE actor_user_id=? AND endpoint=? AND resource_id=? AND key=? AND request_hash=?')
      .bind(response.status, responseJson, actorUserId, endpoint, resourceId, key, hash).run();
    return response;
  } catch (error) {
    await database.prepare('DELETE FROM blog_idempotency_keys WHERE actor_user_id=? AND endpoint=? AND resource_id=? AND key=? AND request_hash=? AND response_status=0')
      .bind(actorUserId, endpoint, resourceId, key, hash).run();
    throw error;
  }
}
