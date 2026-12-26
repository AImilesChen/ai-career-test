import { readAssessment } from '@/lib/server/assessment-request';
import { resultHistory } from '@/lib/server/result-history';
import { NextRequest } from 'next/server';
import { getSession, createAnonymousSession, signSession, createSessionCookieHeader } from '@/lib/server/session';
import { createAssessment, DraftNotFound } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey, acquireIdempotencyKey, storeIdempotencyResponse } from '@/lib/server/ratelimit';


export async function GET(request: NextRequest): Promise<Response> {
  const session = await getSession(request as unknown as Request);
  return jsonResponse({
    signedIn: Boolean(session?.userId),
    results: session ? await resultHistory(session) : [],
  }, { headers: { ...corsHeaders(), 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  let session = await getSession(request as unknown as Request);
  let cookie: string | null = null;
  if (!session) {
    session = await createAnonymousSession();
    const signed = await signSession(session.id, process.env.SESSION_SECRET || '');
    cookie = createSessionCookieHeader(signed);
  }
  const idempotencyKey = request.headers.get('Idempotency-Key');
  if (!idempotencyKey) {
    return errorResponse('Idempotency-Key header required.', 400, 'idempotency_key_required');
  }
  const limit = await checkRateLimit(rateLimitKey('assessment_submit', request as unknown as Request), 10);
  if (!limit.allowed) {
    return errorResponse('Too many requests.', 429, 'rate_limited');
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid JSON.', 400, 'invalid_request');
  }
  const parsed = readAssessment(body, 'submit');
  if ('error' in parsed) return parsed.error;
  const idempotency = await acquireIdempotencyKey(idempotencyKey);
  if (!idempotency.new) {
    return errorResponse('Duplicate submission.', 409, 'idempotency_conflict');
  }
  try {
    const assessment = await createAssessment(session.id, session.userId, parsed.answers, parsed.draftId, parsed.version);
    const response = { id: assessment.id };
    await storeIdempotencyResponse(idempotencyKey, 200, response);
    return jsonResponse(response, { headers: corsHeaders(), cookies: cookie ? [cookie] : undefined });
  } catch (error) {
    if (error instanceof DraftNotFound) return errorResponse('Draft not found.', 404, 'not_found');
    const message = error instanceof Error ? error.message : 'assessment_submit_failed';
    return errorResponse(message, 500, 'assessment_submit_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}

