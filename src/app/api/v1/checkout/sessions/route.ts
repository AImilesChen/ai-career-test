import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { checkoutIdentityReady, createCheckoutSession, findOrCreateOrderByCheckoutSessionId } from '@/lib/server/orders';
import { assessmentBelongsToUser } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';


export async function POST(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  if (!checkoutIdentityReady(session)) return errorResponse('Google sign-in with a valid email is required before payment.', 401, 'google_sign_in_required');
  const limit = await checkRateLimit(rateLimitKey('checkout_create', request as unknown as Request), 10);
  if (!limit.allowed) return errorResponse('Too many requests.', 429, 'rate_limited');

  let body: { plan?: 'report' | 'resume'; assessmentId?: string };
  try {
    body = await request.json();
  } catch {
    return errorResponse('Invalid JSON.', 400, 'invalid_request');
  }
  if (!body.plan || !['report', 'resume'].includes(body.plan)) {
    return errorResponse('Invalid plan.', 400, 'invalid_plan');
  }
  if (!body.assessmentId || typeof body.assessmentId !== 'string') {
    return errorResponse('Assessment ID is required.', 400, 'assessment_id_required');
  }
  const belongs = await assessmentBelongsToUser(body.assessmentId, session.userId!);
  if (!belongs) return errorResponse('Assessment does not belong to this session.', 403, 'forbidden');

  try {
    const checkout = await createCheckoutSession(body.plan, body.assessmentId);
    await findOrCreateOrderByCheckoutSessionId(checkout.sessionId, body.plan, session.id, session.userId, body.assessmentId);
    return jsonResponse({ url: checkout.url }, { headers: corsHeaders() });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'checkout_failed';
    return errorResponse(message, 502, 'checkout_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}

