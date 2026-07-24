import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { createCheckoutSession, findOrCreateOrderByCheckoutSessionId } from '@/lib/server/orders';
import { assessmentBelongsToUser, assessmentBelongsToSession } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';
import { getAddonEligibility } from '@/lib/server/commerce-remediation';
import { env } from '@/lib/server/env';


export async function POST(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const limit = await checkRateLimit(rateLimitKey('checkout_create', request as unknown as Request), 10);
  if (!limit.allowed) return errorResponse('Too many requests.', 429, 'rate_limited');

  const idempotencyKey = request.headers.get('idempotency-key');
  if (!idempotencyKey || idempotencyKey.length > 200) return errorResponse('Idempotency-Key is required.', 400, 'idempotency_key_required');
  let body: { plan?: 'report' | 'resume' | 'report_to_resume_addon'; assessmentId?: string; originalOrderId?: string };
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid JSON.', 400, 'invalid_request');
  }
  if (!body.plan || !['report', 'resume', 'report_to_resume_addon'].includes(body.plan)) {
    return errorResponse('Invalid plan.', 400, 'invalid_plan');
  }
  if (!body.assessmentId || typeof body.assessmentId !== 'string') {
    return errorResponse('Assessment ID is required.', 400, 'assessment_id_required');
  }
  const belongs = session.userId
    ? await assessmentBelongsToUser(body.assessmentId, session.userId)
    : await assessmentBelongsToSession(body.assessmentId, session.id);
  if (!belongs) return errorResponse('Assessment does not belong to this session.', 403, 'forbidden');

  if (body.plan === 'report_to_resume_addon') {
    if (!session.userId || !body.originalOrderId) return errorResponse('Eligible signed-in report order required.', 403, 'original_order_not_found');
    const eligibility = await getAddonEligibility(session.userId, body.assessmentId, body.originalOrderId);
    if (!eligibility.eligible) return errorResponse('This add-on is not available.', eligibility.code === 'ALREADY_OWNED' ? 409 : 403, eligibility.code.toLowerCase());
  }

  const key = `checkout:${session.userId || session.id}:${body.assessmentId}:${body.plan}:${body.originalOrderId || '-'}:${idempotencyKey}`;
  try {
    const existing = await env().DB.prepare('SELECT response FROM idempotency_keys WHERE key = ?').bind(key).first();
    if (existing?.response) return jsonResponse(JSON.parse(String(existing.response)), { headers: corsHeaders() });
    const claim = await env().DB.prepare('INSERT OR IGNORE INTO idempotency_keys (key,created_at) VALUES (?,?)').bind(key, Math.floor(Date.now() / 1000)).run();
    if (!Number(claim.meta?.changes || 0)) return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
    const checkout = await createCheckoutSession(body.plan, body.assessmentId, body.originalOrderId, key);
    await findOrCreateOrderByCheckoutSessionId(checkout.sessionId, body.plan, session.id, session.userId, body.assessmentId, body.originalOrderId);
    await env().DB.prepare('UPDATE idempotency_keys SET status = 200, response = ? WHERE key = ?').bind(JSON.stringify({ url: checkout.url }), key).run();
    return jsonResponse({ url: checkout.url }, { headers: corsHeaders() });
  } catch {
    await env().DB.prepare('DELETE FROM idempotency_keys WHERE key = ? AND response IS NULL').bind(key).run();
    return errorResponse('Checkout is temporarily unavailable.', 502, 'checkout_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}

