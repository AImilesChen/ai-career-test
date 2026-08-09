import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { createCheckoutSession, expireStripeCheckoutSession, findOrCreateOrderByCheckoutSessionId, getPendingAddonOrderForEntitlement, getStripeCheckoutSessionState, updateOrderFromStripeWebhook } from '@/lib/server/orders';
import { assessmentBelongsToUser, assessmentBelongsToSession } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';
import { getAddonEligibility } from '@/lib/server/commerce-remediation';
import { env } from '@/lib/server/env';

const ADDON_REPLAY_SECONDS = 24 * 60 * 60;
const STALE_CLAIM_SECONDS = 60;
const ADDON_CHECKOUT_SECONDS = 23 * 60 * 60;

export const DELETE_STALE_CHECKOUT_CLAIM_SQL = "DELETE FROM idempotency_keys WHERE key = ? AND created_at = ? AND COALESCE(claim_token, '') = ? AND response IS NULL AND status = 102";
export const DELETE_COMPLETED_CHECKOUT_CLAIM_SQL = "DELETE FROM idempotency_keys WHERE key = ? AND created_at = ? AND COALESCE(claim_token, '') = ? AND response IS NOT NULL";
export const STORE_CHECKOUT_RESPONSE_SQL = 'UPDATE idempotency_keys SET status = 200, response = ? WHERE key = ? AND claim_token = ? AND response IS NULL AND status = 102';
export const TAKE_OVER_STALE_CHECKOUT_CLAIM_SQL = "UPDATE idempotency_keys SET created_at = ?, claim_token = ?, stripe_token = COALESCE(stripe_token, ?), stripe_expires_at = COALESCE(stripe_expires_at, ?), stripe_original_order_id = COALESCE(stripe_original_order_id, ?) WHERE key = ? AND created_at = ? AND COALESCE(claim_token, '') = ? AND response IS NULL AND status = 102";
export const RELEASE_CHECKOUT_CLAIM_SQL = "UPDATE idempotency_keys SET created_at = 0, claim_token = '' WHERE key = ? AND claim_token = ? AND response IS NULL AND status = 102";

type CheckoutReplay = { url: string | null; checkoutSessionId?: string; originalOrderId?: string };

export function checkoutUserId(session: { userId: string | null } | null): string | null {
  return session?.userId || null;
}

export function checkoutStripeOperationKey(key: string, stripeToken: string): string {
  return `${key}:stripe-generation:${stripeToken}`;
}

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
  if (!checkoutUserId(session)) return errorResponse('Sign in with Google before checkout.', 401, 'sign_in_required');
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
    if (!eligibility.eligible) {
      const pendingOrder = await getPendingAddonOrderForEntitlement(session.userId, body.assessmentId);
      if (pendingOrder) {
        const stripeSession = await getStripeCheckoutSessionState(pendingOrder.checkoutSessionId);
        if (stripeSession?.status === 'open') {
          const expired = await expireStripeCheckoutSession(pendingOrder.checkoutSessionId);
          if (expired) await updateOrderFromStripeWebhook(pendingOrder.checkoutSessionId, 'expired');
        } else if (stripeSession?.status === 'expired') {
          await updateOrderFromStripeWebhook(pendingOrder.checkoutSessionId, 'expired');
        }
      }
      return errorResponse('This add-on is not available.', eligibility.code === 'ALREADY_OWNED' ? 409 : 403, eligibility.code.toLowerCase());
    }
  }

  const key = checkoutRequestKey(session.userId || session.id, body.assessmentId, body.plan, body.originalOrderId, idempotencyKey);
  let claimToken: string | null = null;
  try {
    const nowEpoch = Math.floor(Date.now() / 1000);
    const existing = await env().DB.prepare('SELECT response, created_at, claim_token, stripe_token, stripe_expires_at, stripe_original_order_id FROM idempotency_keys WHERE key = ?').bind(key).first();
    let replaceExisting = false;
    let completedClaim = false;
    let stripeToken: string | null = null;
    let stripeExpiresAt: number | null = null;
    let stableOriginalOrderId: string | undefined = body.originalOrderId;
    let rotateStaleGeneration = false;

    if (existing?.response) {
      completedClaim = true;
      const replay = JSON.parse(String(existing.response)) as CheckoutReplay;
      if (body.plan === 'report_to_resume_addon' && replay.checkoutSessionId) {
        if (!replay.url) {
          const stripeSession = await getStripeCheckoutSessionState(replay.checkoutSessionId);
          if (stripeSession?.status === 'open' && stripeSession.url) {
            replay.url = stripeSession.url;
            await env().DB.prepare('UPDATE idempotency_keys SET response = ? WHERE key = ? AND response = ?')
              .bind(JSON.stringify(replay), key, String(existing.response))
              .run();
          } else if (stripeSession?.status === 'expired') {
            await updateOrderFromStripeWebhook(replay.checkoutSessionId, 'expired');
            replaceExisting = true;
          } else {
            return errorResponse('Previous checkout is still processing.', 409, 'prior_checkout_processing');
          }
        }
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
      if (!replaceExisting && replay.url) return jsonResponse({ url: replay.url }, { headers: corsHeaders() });
      if (!replaceExisting) return errorResponse('Previous checkout is still processing.', 409, 'prior_checkout_processing');
    } else if (existing) {
      replaceExisting = shouldReplaceAddonClaim(Number(existing.created_at || 0), false, nowEpoch);
      if (!replaceExisting) return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
    }

    if (existing && replaceExisting && !completedClaim && body.plan === 'report_to_resume_addon' && session.userId) {
      stableOriginalOrderId = existing.stripe_original_order_id
        ? String(existing.stripe_original_order_id)
        : body.originalOrderId;
      stripeExpiresAt = Number(existing.stripe_expires_at || nowEpoch + ADDON_CHECKOUT_SECONDS);
      const stableEligibility = stableOriginalOrderId
        ? await getAddonEligibility(session.userId, body.assessmentId, stableOriginalOrderId)
        : { eligible: false };
      const pendingOrder = await getPendingAddonOrderForEntitlement(session.userId, body.assessmentId);

      if (pendingOrder) {
        const stripeSession = await getStripeCheckoutSessionState(pendingOrder.checkoutSessionId);
        if (stripeSession?.status === 'open' && stripeSession.url && stableEligibility.eligible) {
          const replay: CheckoutReplay = {
            url: stripeSession.url,
            checkoutSessionId: pendingOrder.checkoutSessionId,
            originalOrderId: pendingOrder.originalOrderId || stableOriginalOrderId,
          };
          const recovered = await env().DB.prepare(STORE_CHECKOUT_RESPONSE_SQL)
            .bind(JSON.stringify(replay), key, String(existing.claim_token || ''))
            .run();
          if (Number(recovered.meta?.changes || 0)) {
            return jsonResponse({ url: stripeSession.url }, { headers: corsHeaders() });
          }
          return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
        }
        if (stripeSession?.status === 'open' && !stableEligibility.eligible) {
          const expired = await expireStripeCheckoutSession(pendingOrder.checkoutSessionId);
          if (!expired) return errorResponse('Previous checkout is still processing.', 409, 'prior_checkout_processing');
          await updateOrderFromStripeWebhook(pendingOrder.checkoutSessionId, 'expired');
          rotateStaleGeneration = true;
        } else if (stripeSession?.status === 'expired') {
          await updateOrderFromStripeWebhook(pendingOrder.checkoutSessionId, 'expired');
          rotateStaleGeneration = true;
        } else if (stripeSession?.status !== 'open') {
          return errorResponse('Previous checkout is still processing.', 409, 'prior_checkout_processing');
        }
      } else if (!stableEligibility.eligible && nowEpoch < stripeExpiresAt) {
        return errorResponse('Previous checkout is still processing.', 409, 'prior_checkout_processing');
      } else if (nowEpoch >= stripeExpiresAt) {
        // No order means no checkout URL was ever returned. Once its maximum
        // lifetime has elapsed, rotating the unexposed generation is safe.
        rotateStaleGeneration = true;
      }
    }

    if (existing && replaceExisting && (completedClaim || rotateStaleGeneration)) {
      const previousToken = String(existing.claim_token || '');
      const deleteSql = completedClaim ? DELETE_COMPLETED_CHECKOUT_CLAIM_SQL : DELETE_STALE_CHECKOUT_CLAIM_SQL;
      const removed = await env().DB.prepare(deleteSql)
        .bind(key, Number(existing.created_at || 0), previousToken)
        .run();
      if (!Number(removed.meta?.changes || 0)) return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
      stableOriginalOrderId = body.originalOrderId;
    }

    claimToken = crypto.randomUUID();
    if (existing && replaceExisting && !completedClaim && !rotateStaleGeneration) {
      stripeToken = String(existing.stripe_token || crypto.randomUUID());
      stripeExpiresAt = Number(existing.stripe_expires_at || nowEpoch + ADDON_CHECKOUT_SECONDS);
      stableOriginalOrderId = existing.stripe_original_order_id
        ? String(existing.stripe_original_order_id)
        : body.originalOrderId;
      const taken = await env().DB.prepare(TAKE_OVER_STALE_CHECKOUT_CLAIM_SQL)
        .bind(
          nowEpoch,
          claimToken,
          stripeToken,
          stripeExpiresAt,
          stableOriginalOrderId || null,
          key,
          Number(existing.created_at || 0),
          String(existing.claim_token || ''),
        )
        .run();
      if (!Number(taken.meta?.changes || 0)) return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
    } else {
      stripeToken = crypto.randomUUID();
      stripeExpiresAt = nowEpoch + ADDON_CHECKOUT_SECONDS;
      const claim = await env().DB.prepare('INSERT OR IGNORE INTO idempotency_keys (key,created_at,status,claim_token,stripe_token,stripe_expires_at,stripe_original_order_id) VALUES (?,?,?,?,?,?,?)')
        .bind(key, nowEpoch, 102, claimToken, stripeToken, stripeExpiresAt, stableOriginalOrderId || null)
        .run();
      if (!Number(claim.meta?.changes || 0)) return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
    }

    const checkout = await createCheckoutSession(
      body.plan,
      body.assessmentId,
      stableOriginalOrderId,
      checkoutStripeOperationKey(key, stripeToken),
      stripeExpiresAt,
    );
    await findOrCreateOrderByCheckoutSessionId(checkout.sessionId, body.plan, session.id, session.userId, body.assessmentId, stableOriginalOrderId);
    const stored = await env().DB.prepare(STORE_CHECKOUT_RESPONSE_SQL)
      .bind(JSON.stringify({ url: checkout.url, checkoutSessionId: checkout.sessionId, originalOrderId: stableOriginalOrderId }), key, claimToken)
      .run();
    if (!Number(stored.meta?.changes || 0)) {
      const successor = await env().DB.prepare('SELECT response FROM idempotency_keys WHERE key = ?').bind(key).first();
      if (successor?.response) {
        const replay = JSON.parse(String(successor.response)) as CheckoutReplay;
        if (replay.url) return jsonResponse({ url: replay.url }, { headers: corsHeaders() });
      }
      return errorResponse('Checkout is already being created.', 409, 'request_in_progress');
    }
    return jsonResponse({ url: checkout.url }, { headers: corsHeaders() });
  } catch {
    if (claimToken) {
      try {
        await env().DB.prepare(RELEASE_CHECKOUT_CLAIM_SQL).bind(key, claimToken).run();
      } catch {
        // Preserve the original checkout failure response if D1 cleanup is also unavailable.
      }
    }
    return errorResponse('Checkout is temporarily unavailable.', 502, 'checkout_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
