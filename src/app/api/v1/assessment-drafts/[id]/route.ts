import { NextRequest } from 'next/server';
import { getSession, createAnonymousSession, signSession, createSessionCookieHeader } from '@/lib/server/session';
import { getDraft, updateDraft } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';

export const runtime = 'edge';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  let session = await getSession(request as unknown as Request);
  let cookie: string | null = null;
  if (!session) {
    session = await createAnonymousSession();
    const signed = await signSession(session.id, process.env.SESSION_SECRET || '');
    cookie = createSessionCookieHeader(signed);
  }
  const { id } = await params;
  const limit = await checkRateLimit(rateLimitKey('draft_update', request as unknown as Request), 60);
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
    const draft = await updateDraft(id, session.id, body.answers);
    return jsonResponse(draft, { headers: corsHeaders(), cookies: cookie ? [cookie] : undefined });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'draft_update_failed';
    if (message.includes('not found')) return errorResponse('Draft not found.', 404, 'not_found');
    return errorResponse(message, 500, 'draft_update_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
