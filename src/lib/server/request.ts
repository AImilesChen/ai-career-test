import { NextRequest } from 'next/server';
import { env } from '@/lib/server/env';
import type { CloudflareEnv } from '@/lib/server/env';

export function getCloudflareEnv(): CloudflareEnv {
  return env();
}

export function getRequestIp(request: NextRequest): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for') ||
    'unknown'
  );
}

export function getSessionId(request: NextRequest): string | null {
  const cookie = request.cookies.get('__aict_session');
  return cookie?.value || null;
}

export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const allowed = (env().FRONTEND_ORIGIN || '').split(',').map((o) => o.trim()).filter(Boolean);
  if (allowed.length === 0) return true;
  return allowed.includes(origin);
}
