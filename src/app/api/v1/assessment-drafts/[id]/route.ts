import { readAssessment } from '@/lib/server/assessment-request';
import { NextRequest } from 'next/server';
import { getSession, createAnonymousSession, signSession, createSessionCookieHeader } from '@/lib/server/session';
import { updateDraft, DraftNotFound } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';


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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid JSON.', 400, 'invalid_request');
  }
  const parsed = readAssessment(body, 'update', id);
  if ('error' in parsed) return parsed.error;
  try {
    const draft = await updateDraft(id, session.id, parsed.answers, parsed.version);
    return jsonResponse(draft, { headers: corsHeaders(), cookies: cookie ? [cookie] : undefined });
  } catch (error) {
    if (error instanceof DraftNotFound) return errorResponse('Draft not found.', 404, 'not_found');
    const message = error instanceof Error ? error.message : 'draft_update_failed';
    return errorResponse(message, 500, 'draft_update_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
