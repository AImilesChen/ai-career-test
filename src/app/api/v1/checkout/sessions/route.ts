import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { createCheckoutSession, expireStripeCheckoutSession, findOrCreateOrderByCheckoutSessionId, getStripeCheckoutSessionState, updateOrderFromStripeWebhook } from '@/lib/server/orders';
import { assessmentBelongsToUser, assessmentBelongsToSession } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';
import { getAddonEligibility } from '@/lib/server/commerce-remediation';
import { env } from '@/lib/server/env';

const ADDON_REPLAY_SECONDS = 24 * 60 * 60;
const STALE_CLAIM_SECONDS = 60;

export const DELETE_STALE_CHECKOUT_CLAIM_SQL = "DELETE FROM idempotency_keys WHERE key = ? AND created_at = ? AND COALESCE(claim_token, '') = ? AND response IS NULL AND status = 102";
export const DELETE_COMPLETED_CHECKOUT_CLAIM_SQL = "DELETE FROM idempotency_keys WHERE key = ? AND created_at = ? AND COALESCE(claim_token, '') = ? AND response IS NOT NULL";
export const STORE_CHECKOUT_RESPONSE_SQL = 'UPDATE idempotency_keys SET status = 200, response = ? WHERE key = ? AND claim_token = ? AND response IS NULL AND status = 102';

type CheckoutReplay = { url: string; checkoutSessionId?: string; originalOrderId?: string };

export function checkoutRequestKey(subject: string, assessmentId: string, plan: string, originalOrderId: string | undefined, clientKey: string): string {
  if (plan === 'report_to_resume_addon') return `checkout:${subject}:${assessmentId}:${plan}:addon-current`;
  return `checkout:${subject}:${assessmentId}:${plan}:${originalOrderId || '-'}:${clientKey}`;
}

export function shouldReplaceAddonClaim(createdAt: number, hasResponse: boolean, nowEpoch: number, stripeStatus: string | null = null): boolean {
  return hasResponse
    ? nowEpoch - createdAt >= ADDON_REPLAY_SECONDS && stripeStatus === 'expired'
    : nowEpoch - createdAt >= STALE_CLAIM_SECONDS;
}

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

  const key = checkoutRequestKey(session.userId || session.id, body.assessmentId, body.plan, body.originalOrderId, idempotencyKey);
  let claimToken: string | null = null;
  try {
    const nowEpoch = Math.floor(Date.now() / 1000);
    const existing = await env().DB.prepare('SELECT response, created_at, claim_token FROM idempotency_keys WHERE key = ?').bind(key).first();
    let replaceExisting = false;
    let completedClaim = false;

    if (existing?.response) {
      completedClaim = true;
      const replay = JSON.parse(String(existing.response)) as CheckoutReplay;
      if (body.plan === 'report_to_resume_addon' && replay.checkoutSessionId) {
        const switchedBaseOrder = Boolean(replay.originalOrderId && replay.originalOrderId !== body.originalOrderId);
        if (switchedBaseOrder && session.userId) {
          const storedEligibility = await getAddonEligibility(session.userId, body.assessmentId, replay.originalOrderId as string);
          if (!storedEligibility.eligible) {
            const stripeSession = await getStripeCheckoutSessionState(replay.checkoutSessionId);
            if (stripeSession?.status === 'open') {
              const expired = await expireStripeCheckoutSession(replay.checkoutSessionId);
              if (!expired) return errorResponse('Previous checkout is still processing.', 409, 'prior_checkout_processing');
              await updateOrderFromStripeWebhook(replay.checkoutSessionId, 'expired');
              replaceExisting = true;
            } else if (stripeSession?.status === 'expired') {
              await updateOrderFromStripeWebhook(replay.checkoutSessionId, 'expired');
              replaceExisting = true;
            } else {
              return errorResponse('Previous checkout is still processing.', 409, 'prior_checkout_processing');
            }
          }
        }
        if (!replaceExisting && nowEpoch - Number(existing.created_at || 0) >= ADDON_REPLAY_SECONDS) {
          const stripeSession = await getStripeCheckoutSessionState(replay.checkoutSessionId);
          if (stripeSession?.status === 'expired') {
            await updateOrderFromStripeWebhook(replay.checkoutSessionId, 'expired');
            replaceExisting = true;
          }
        }
      }
      if (!replaceExisting) return jsonResponse({ url: replay.url }, { headers: corsHeaders() });
    } else if (existing) {
      replaceExisting = body.plan === 'report_to_resume_addon'
        && shouldReplaceAddonClaim(Number(existing.created_at || 0), false, nowEpoch);
      if (!replaceExisting) return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
    }

    if (existing && replaceExisting) {
      const previousToken = String(existing.claim_token || '');
      const deleteSql = completedClaim ? DELETE_COMPLETED_CHECKOUT_CLAIM_SQL : DELETE_STALE_CHECKOUT_CLAIM_SQL;
      const removed = await env().DB.prepare(deleteSql)
        .bind(key, Number(existing.created_at || 0), previousToken)
        .run();
      if (!Number(removed.meta?.changes || 0)) return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
    }

    claimToken = crypto.randomUUID();
    const claim = await env().DB.prepare('INSERT OR IGNORE INTO idempotency_keys (key,created_at,status,claim_token) VALUES (?,?,?,?)')
      .bind(key, nowEpoch, 102, claimToken)
      .run();
    if (!Number(claim.meta?.changes || 0)) return errorResponse('Checkout is already being created.', 409, 'request_in_progress');

    const checkout = await createCheckoutSession(body.plan, body.assessmentId, body.originalOrderId, `${key}:${claimToken}`);
    await findOrCreateOrderByCheckoutSessionId(checkout.sessionId, body.plan, session.id, session.userId, body.assessmentId, body.originalOrderId);
    const stored = await env().DB.prepare(STORE_CHECKOUT_RESPONSE_SQL)
      .bind(JSON.stringify({ url: checkout.url, checkoutSessionId: checkout.sessionId, originalOrderId: body.originalOrderId }), key, claimToken)
      .run();
    if (!Number(stored.meta?.changes || 0)) {
      const successor = await env().DB.prepare('SELECT response FROM idempotency_keys WHERE key = ?').bind(key).first();
      if (successor?.response) {
        const replay = JSON.parse(String(successor.response)) as CheckoutReplay;
        return jsonResponse({ url: replay.url }, { headers: corsHeaders() });
      }
      return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
    }
    return jsonResponse({ url: checkout.url }, { headers: corsHeaders() });
  } catch {
    if (claimToken) {
      await env().DB.prepare('DELETE FROM idempotency_keys WHERE key = ? AND claim_token = ? AND response IS NULL AND status = 102').bind(key, claimToken).run();
    }
    return errorResponse('Checkout is temporarily unavailable.', 502, 'checkout_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
