import { env } from './env';

export interface JsonResponseOptions {
  status?: number;
  headers?: Record<string, string>;
  cookies?: string[];
}

export function jsonResponse(body: unknown, options: JsonResponseOptions = {}): Response {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (options.cookies) {
    for (const cookie of options.cookies) headers.append('Set-Cookie', cookie);
  }
  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) headers.set(key, value);
  }
  return Response.json(body, { status: options.status ?? 200, headers });
}

export function errorResponse(message: string, status: number, code: string, options?: { cookies?: string[] }): Response {
  return jsonResponse({ error: { message, code } }, { status, cookies: options?.cookies });
}

export function redirectResponse(location: string, status: 302 | 303 = 302, cookies?: string[]): Response {
  const headers = new Headers({ Location: location });
  if (cookies) {
    for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  }
  return new Response(null, { status, headers });
}

export function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': env().FRONTEND_ORIGIN || '*',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key',
  };
}

export function handleOptions(): Response {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export function allowedRedirectUri(input: string): string | null {
  if (!input) return null;
  if (input.startsWith('/') && !input.startsWith('//') && !input.includes('\\')) return input;
  try {
    const url = new URL(input);
    const allowed = (env().FRONTEND_ORIGIN || '').split(',').map((o) => o.trim()).filter(Boolean);
    if (allowed.length === 0) return null; // production must set FRONTEND_ORIGIN; reject unknowns
    if (!allowed.includes(`${url.protocol}//${url.host}`)) return null;
    return input;
  } catch {
    return null;
  }
}
