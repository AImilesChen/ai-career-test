import { env } from './env';
import { generateToken, sha256 } from './crypto';
import { allowedRedirectUri } from './http';

const STATE_TTL_SECONDS = 10 * 60; // 10 minutes

export interface OAuthState {
  state: string;
  nonce: string;
  codeChallenge: string;
  returnTo: string;
  csrfToken: string;
  createdAt: number;
}

export async function storeOAuthState(state: OAuthState): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await env().DB.prepare(
    `INSERT INTO oauth_states (state, nonce, code_challenge, return_to, csrf_token, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(state.state, state.nonce, state.codeChallenge, state.returnTo, state.csrfToken, now, now + STATE_TTL_SECONDS)
    .run();
}

export async function retrieveAndDeleteOAuthState(state: string): Promise<OAuthState | null> {
  const row = await env().DB.prepare('SELECT * FROM oauth_states WHERE state = ? AND expires_at > ?')
    .bind(state, Math.floor(Date.now() / 1000))
    .first();
  if (!row) return null;
  await env().DB.prepare('DELETE FROM oauth_states WHERE state = ?').bind(state).run();
  return {
    state: row.state as string,
    nonce: row.nonce as string,
    codeChallenge: row.code_challenge as string,
    returnTo: row.return_to as string,
    csrfToken: row.csrf_token as string,
    createdAt: row.created_at as number,
  };
}

export function generateCodeVerifier(): string {
  return base64UrlEncode(generateToken(32));
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  return sha256(verifier);
}

export async function buildGoogleAuthUrl(returnTo: string): Promise<{ url: string; state: OAuthState; cookies: string[] }> {
  const e = env();
  const redirectUri = e.GOOGLE_REDIRECT_URI || `${e.BASE_URL}/v1/auth/google/callback`;
  const validReturnTo = allowedRedirectUri(returnTo) || '/';
  const verifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(verifier);
  const state: OAuthState = {
    state: generateToken(16),
    nonce: generateToken(16),
    codeChallenge: verifier, // store verifier as challenge for exchange
    returnTo: validReturnTo,
    csrfToken: generateToken(16),
    createdAt: Date.now(),
  };
  await storeOAuthState(state);

  const params = new URLSearchParams({
    client_id: e.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state: state.state,
    nonce: state.nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  return {
    url,
    state,
    cookies: [
      `__aict_oauth_state=${state.state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${STATE_TTL_SECONDS}`,
      `__aict_csrf=${state.csrfToken}; Secure; SameSite=Lax; Path=/; Max-Age=${STATE_TTL_SECONDS}`,
    ],
  };
}

export async function exchangeGoogleCode(code: string, stored: OAuthState): Promise<{ sub: string; email: string; name: string; picture: string | null }> {
  const e = env();
  const redirectUri = e.GOOGLE_REDIRECT_URI || `${e.BASE_URL}/v1/auth/google/callback`;
  const body = new URLSearchParams({
    code,
    client_id: e.GOOGLE_CLIENT_ID,
    client_secret: e.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
    code_verifier: stored.codeChallenge,
  });
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!tokenRes.ok) {
    const err = await tokenRes.text().catch(() => 'unknown');
    throw new Error(`Google token exchange failed: ${tokenRes.status} ${err}`);
  }
  const tokenData = (await tokenRes.json()) as { id_token: string };
  const idToken = tokenData.id_token;
  if (!idToken) throw new Error('Missing id_token');
  // Verify id_token claims (issuer, audience, nonce) via Google's public keys
  const payload = await verifyGoogleIdToken(idToken, stored.nonce);
  return { sub: payload.sub, email: requireVerifiedGoogleEmail(payload), name: payload.name, picture: payload.picture ?? null };
}

export interface GoogleIdTokenPayload {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
  picture?: string;
  nonce?: string;
  iss: string;
  aud: string;
  exp: number;
}

export async function verifyGoogleIdToken(idToken: string, expectedNonce: string): Promise<GoogleIdTokenPayload> {
  const [headerB64] = idToken.split('.');
  if (!headerB64) throw new Error('Invalid id_token header');
  const header = JSON.parse(base64UrlDecode(headerB64)) as { kid: string };
  const kid = header.kid;
  const jwks = await fetch('https://www.googleapis.com/oauth2/v3/certs').then((r) => r.json());
  const keys = (jwks as { keys: { kid: string; n: string; e: string }[] }).keys;
  const key = keys.find((k) => k.kid === kid);
  if (!key) throw new Error('Google signing key not found');
  const imported = await crypto.subtle.importKey(
    'jwk',
    { kty: 'RSA', n: key.n, e: key.e, alg: 'RS256', use: 'sig' },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const [hB64, pB64, sigB64] = idToken.split('.');
  const signature = base64UrlToArrayBuffer(sigB64);
  const signed = new TextEncoder().encode(`${hB64}.${pB64}`);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', imported, signature, signed);
  if (!valid) throw new Error('Invalid id_token signature');
  const payload = JSON.parse(base64UrlDecode(pB64)) as GoogleIdTokenPayload;
  const e = env();
  if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') throw new Error('Invalid iss');
  if (payload.aud !== e.GOOGLE_CLIENT_ID) throw new Error('Invalid aud');
  if (payload.nonce !== expectedNonce) throw new Error('Invalid nonce');
  if (payload.exp < Math.floor(Date.now() / 1000)) throw new Error('id_token expired');
  requireVerifiedGoogleEmail(payload);
  return payload;
}

export function requireVerifiedGoogleEmail(payload: Pick<GoogleIdTokenPayload, 'email' | 'email_verified'>): string {
  if (payload.email_verified !== true) throw new Error('Google email is not verified');
  return payload.email.trim().toLowerCase();
}

function base64UrlToArrayBuffer(input: string): ArrayBuffer {
  const decoded = base64UrlDecode(input);
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes.buffer;
}

function base64UrlEncode(input: string): string {
  return btoa(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(input.length + ((4 - (input.length % 4)) % 4), '=');
  return atob(padded);
}

export async function findOrCreateUser(sub: string, email: string, name: string, picture: string | null): Promise<string> {
  const e = env();
  const existing = await e.DB.prepare('SELECT id FROM users WHERE provider_id = ?').bind(sub).first();
  const id = existing ? String(existing.id) : `usr_${generateToken(8)}`;
  if (!existing) {
    const now = Math.floor(Date.now() / 1000);
    await e.DB.prepare(
      `INSERT INTO users (id, provider, provider_id, email, name, picture, created_at, updated_at)
       VALUES (?, 'google', ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, sub, email, name, picture, now, now)
      .run();
  }
  await activatePendingBlogRoles(id, email);
  return id;
}

async function activatePendingBlogRoles(userId: string, email: string): Promise<void> {
  const e = env();
  const accountEmail = email.trim().toLowerCase();
  const pending = await e.DB.prepare("SELECT role,granted_by,granted_at FROM blog_role_email_grants WHERE account_email=? AND status='pending'")
    .bind(accountEmail).all();
  const grants = (pending.results || []) as Array<{ role: string; granted_by: string; granted_at: string }>;
  if (!grants.length) return;
  const activatedAt = new Date().toISOString();
  const statements = grants.flatMap((grant) => [
    e.DB.prepare("INSERT INTO blog_role_assignments(user_id,role,status,granted_by,granted_at,revoked_by,revoked_at) VALUES(?,?,'active',?,?,NULL,NULL) ON CONFLICT(user_id,role) DO UPDATE SET status='active',granted_by=excluded.granted_by,granted_at=excluded.granted_at,revoked_by=NULL,revoked_at=NULL")
      .bind(userId, grant.role, grant.granted_by, grant.granted_at),
    e.DB.prepare("UPDATE blog_role_email_grants SET status='activated',activated_user_id=?,activated_at=? WHERE account_email=? AND role=? AND status='pending'")
      .bind(userId, activatedAt, accountEmail, grant.role),
  ]);
  statements.push(e.DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'access_activate','role_email_grant',?,?,?)")
    .bind(crypto.randomUUID(), userId, accountEmail, JSON.stringify({ roles: grants.map((grant) => grant.role) }), activatedAt));
  await e.DB.batch(statements);
}

import { generateToken as gt } from './crypto';
export { gt as generateToken };
