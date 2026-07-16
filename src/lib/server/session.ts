import { env } from './env';
import { constantTimeEqual, generateToken } from './crypto';

export interface Session {
  id: string;
  userId: string | null;
  email: string | null;
  name: string | null;
  picture: string | null;
  csrfToken: string;
  createdAt: number;
  expiresAt: number;
}

const COOKIE_NAME = '__aict_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  path: string;
  maxAge: number;
}

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  };
}

function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const directives = [`${name}=${value}`];
  if (options.httpOnly) directives.push('HttpOnly');
  if (options.secure) directives.push('Secure');
  directives.push(`SameSite=${options.sameSite}`, `Path=${options.path}`, `Max-Age=${options.maxAge}`);
  return directives.join('; ');
}

function parseCookies(header: string | null): Record<string, string> {
  if (!header) return {};
  return Object.fromEntries(
    header.split(';').map((part) => {
      const [name, ...rest] = part.trim().split('=');
      return [name, decodeURIComponent(rest.join('='))];
    }),
  );
}

export function getSessionCookie(header: string | null): string | null {
  return parseCookies(header)[COOKIE_NAME] || null;
}

export function setSessionCookie(sessionToken: string, keep?: boolean): string {
  const opts = cookieOptions();
  if (keep === false) {
    opts.maxAge = 0;
  }
  return serializeCookie(COOKIE_NAME, sessionToken, opts);
}

export function generateCsrfToken(): string {
  return generateToken(16);
}

export function createSessionCookieHeader(sessionToken: string, keep?: boolean): string {
  return setSessionCookie(sessionToken, keep);
}

export function createClearSessionCookieHeader(): string {
  return setSessionCookie('', false);
}

export async function signSession(token: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(token));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${token}.${hex}`;
}

export async function verifySession(value: string, secret: string): Promise<string | null> {
  const [token, hex] = value.split('.');
  if (!token || !hex || hex.length !== 64) return null;
  const expected = await signSession(token, secret);
  if (!constantTimeEqual(value, expected)) return null;
  return token;
}

export async function getSession(request: Request): Promise<Session | null> {
  const cookie = getSessionCookie(request.headers.get('cookie'));
  if (!cookie) return null;
  const token = await verifySession(cookie, env().SESSION_SECRET);
  if (!token) return null;
  const row = await env().DB.prepare('SELECT * FROM sessions WHERE id = ? AND expires_at > ?')
    .bind(token, Math.floor(Date.now() / 1000))
    .first();
  if (!row) return null;
  return {
    id: row.id as string,
    userId: row.user_id as string | null,
    email: row.email as string | null,
    name: row.name as string | null,
    picture: row.picture as string | null,
    csrfToken: row.csrf_token as string,
    createdAt: row.created_at as number,
    expiresAt: row.expires_at as number,
  };
}

export async function createAnonymousSession(): Promise<Session> {
  const token = generateToken(16);
  const now = Math.floor(Date.now() / 1000);
  const id = token;
  await env().DB.prepare(
    `INSERT INTO sessions (id, user_id, email, name, picture, csrf_token, created_at, updated_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, null, null, null, null, generateCsrfToken(), now, now, now + SESSION_TTL_SECONDS)
    .run();
  return {
    id,
    userId: null,
    email: null,
    name: null,
    picture: null,
    csrfToken: '', // returned from DB
    createdAt: now,
    expiresAt: now + SESSION_TTL_SECONDS,
  };
}

export async function createUserSession(userId: string, email: string, name: string | null, picture: string | null): Promise<Session> {
  const token = generateToken(16);
  const now = Math.floor(Date.now() / 1000);
  await env().DB.prepare(
    `INSERT INTO sessions (id, user_id, email, name, picture, csrf_token, created_at, updated_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(token, userId, email, name, picture, generateCsrfToken(), now, now, now + SESSION_TTL_SECONDS)
    .run();
  return {
    id: token,
    userId,
    email,
    name,
    picture,
    csrfToken: '',
    createdAt: now,
    expiresAt: now + SESSION_TTL_SECONDS,
  };
}

export async function revokeSession(token: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  // Preserve durable orders despite the legacy orders.session_id ON DELETE CASCADE.
  // Expiration invalidates authentication; PII is minimized on the retained anchor row.
  await env().DB.prepare(
    `UPDATE sessions SET user_id = NULL, email = NULL, name = NULL, picture = NULL,
       updated_at = ?, expires_at = 0
     WHERE id = ? AND EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)`,
  ).bind(now, token).run();
  await env().DB.prepare(
    'DELETE FROM sessions WHERE id = ? AND NOT EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)',
  ).bind(token).run();
}

export function requireSession(request: Request): Promise<Session | null> {
  return getSession(request);
}

export async function refreshSession(session: Session): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await env().DB.prepare('UPDATE sessions SET updated_at = ?, expires_at = ? WHERE id = ?')
    .bind(now, now + SESSION_TTL_SECONDS, session.id)
    .run();
}

export function csrfCookieHeader(csrfToken: string): string {
  return `__aict_csrf=${csrfToken}; HttpOnly=false; Secure=true; SameSite=lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function getCsrfTokenFromHeader(request: Request): string | null {
  const cookies = parseCookies(request.headers.get('cookie'));
  return cookies.__aict_csrf || null;
}
