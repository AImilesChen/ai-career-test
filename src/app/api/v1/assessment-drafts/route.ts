import { NextRequest } from 'next/server';
import { getSession, createAnonymousSession, signSession, createSessionCookieHeader } from '@/lib/server/session';
import { createDraft } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';

export const runtime = 'edge';

export async function POST(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  let session = await getSession(request as unknown as Request);
  let cookie: string | null = null;
  if (!session) {
    session = await createAnonymousSession();
    const signed = await signSession(session.id, process.env.SESSION_SECRET || '');
    cookie = createSessionCookieHeader(signed);
  }
  const limit = await checkRateLimit(rateLimitKey('draft_create', request as unknown as Request), 30);
  if (!limit.allowed) {
    return errorResponse('Too many requests.', 429, 'rate_limited');
  }
  let body: { answers?: Record<number, number> };
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid JSON.', 400, 'invalid_request');
  }
  if (!body.answers || typeof body.answers !== 'object') {
    return errorResponse('answers required', 400, 'invalid_request');
  }
  try {
    const draft = await createDraft(session.id, body.answers);
    return jsonResponse(draft, { headers: corsHeaders(), cookies: cookie ? [cookie] : undefined });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'draft_create_failed';
    return errorResponse(message, 500, 'draft_create_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}

import { env } from '@/lib/server/env';
