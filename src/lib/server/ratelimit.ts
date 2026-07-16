import { env } from './env';
import { generateId } from './crypto';

const RATE_LIMIT_WINDOW_SECONDS = 60;

export interface RateLimit {
  key: string;
  windowStart: number;
  count: number;
  allowed: boolean;
}

export async function checkRateLimit(key: string, maxRequests: number, windowSeconds = RATE_LIMIT_WINDOW_SECONDS): Promise<RateLimit> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / windowSeconds) * windowSeconds;
  const row = await env().DB.prepare('SELECT * FROM rate_limits WHERE key = ? AND window_start = ?').bind(key, windowStart).first();
  const count = ((row?.count as number) || 0) + 1;
  if (count > maxRequests) {
    return { key, windowStart, count: row?.count as number, allowed: false };
  }
  if (!row) {
    await env().DB.prepare('INSERT INTO rate_limits (key, window_start, count, updated_at) VALUES (?, ?, ?, ?)')
      .bind(key, windowStart, 1, now)
      .run();
    return { key, windowStart, count: 1, allowed: true };
  }
  await env().DB.prepare('UPDATE rate_limits SET count = count + 1, updated_at = ? WHERE key = ? AND window_start = ?')
    .bind(now, key, windowStart)
    .run();
  return { key, windowStart, count, allowed: true };
}

export function rateLimitKey(prefix: string, request: Request): string {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  return `${prefix}:${ip}`;
}

export async function acquireIdempotencyKey(key: string): Promise<{ new: boolean; status?: number }> {
  const now = Math.floor(Date.now() / 1000);
  const existing = await env().DB.prepare('SELECT * FROM idempotency_keys WHERE key = ?').bind(key).first();
  if (existing) {
    return { new: false, status: existing.status as number };
  }
  await env().DB.prepare('INSERT INTO idempotency_keys (key, created_at) VALUES (?, ?)').bind(key, now).run();
  return { new: true };
}

export async function storeIdempotencyResponse(key: string, status: number, response: unknown): Promise<void> {
  await env().DB.prepare('UPDATE idempotency_keys SET status = ?, response = ? WHERE key = ?')
    .bind(status, JSON.stringify(response), key)
    .run();
}

export async function logAudit(entityType: string, entityId: string, action: string, source: string, payload: unknown): Promise<void> {
  const id = generateId('aud');
  const now = new Date().toISOString();
  await env().DB.prepare(
    'INSERT INTO audit_logs (id, entity_type, entity_id, action, source, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, entityType, entityId, action, source, JSON.stringify(payload), now)
    .run();
}
