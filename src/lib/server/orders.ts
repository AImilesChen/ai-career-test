import { env } from './env';
import { generateId } from './crypto';
import { downgradeGrowthUpgrade, reconcileGrowthUpgrade } from './growth-upgrade';
import { getStripeRuntimeConfig, requireStripePrice } from './stripe-config';
import { PLAN_AMOUNTS, validateStripePrice, type Plan } from './stripe-guards';

export { PLAN_AMOUNTS };

export type OrderStatus = 'checkout_pending' | 'processing' | 'paid' | 'fulfilled' | 'failed' | 'refunded';
export type Entitlement = 'pending' | 'active' | 'revoked';
export type { Plan };
export type SettlementEvent = 'checkout_complete' | 'checkout_expired' | 'checkout_open' | 'refunded' | 'dispute_opened';

/** Stripe delivery is unordered. Refund/dispute revocation is terminal for one order. */
export function settleOrderState(status: OrderStatus, entitlement: Entitlement, event: SettlementEvent): Pick<Order, 'status' | 'entitlement'> {
  if (status === 'refunded') return { status, entitlement: 'revoked' };
  if (event === 'refunded' || event === 'dispute_opened') return { status: 'refunded', entitlement: 'revoked' };
  if (status === 'fulfilled' || status === 'paid') return { status, entitlement };
  if (entitlement === 'revoked' && event === 'checkout_complete') return { status, entitlement };
  if (event === 'checkout_complete') return { status: 'paid', entitlement: 'active' };
  if (event === 'checkout_expired') return { status: 'failed', entitlement: 'revoked' };
  if (event === 'checkout_open') return { status: 'checkout_pending', entitlement };
  return { status, entitlement };
}

export interface Order {
  id: string;
  status: OrderStatus;
  entitlement: Entitlement;
  plan: Plan;
  checkoutSessionId: string;
  assessmentId: string | null;
  sessionId: string;
  userId: string | null;
  amount: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  originalOrderId: string | null;
  fulfilledAt: string | null;
}

export async function createOrder(input: {
  checkoutSessionId: string;
  plan: Plan;
  sessionId: string;
  userId: string | null;
  assessmentId?: string;
  amount?: number;
  currency?: string;
  originalOrderId?: string;
}): Promise<Order> {
  const id = generateId('ord');
  const now = new Date().toISOString();
  const plan = input.plan;
  const amount = input.amount ?? PLAN_AMOUNTS[plan]; // cents
  const currency = input.currency || 'usd';
  await env().DB.prepare(
    `INSERT INTO orders (id, checkout_session_id, plan, session_id, user_id, assessment_id, amount, currency, original_order_id, status, entitlement, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'checkout_pending', 'pending', ?, ?)`,
  )
    .bind(
      id,
      input.checkoutSessionId,
      plan,
      input.sessionId,
      input.userId ?? null,
      input.assessmentId ?? null,
      amount,
      currency,
      input.originalOrderId ?? null,
      now,
      now,
    )
    .run();
  return {
    id,
    status: 'checkout_pending',
    entitlement: 'pending',
    plan,
    checkoutSessionId: input.checkoutSessionId,
    assessmentId: input.assessmentId ?? null,
    sessionId: input.sessionId,
    userId: input.userId ?? null,
    amount,
    currency,
    createdAt: now,
    updatedAt: now,
    originalOrderId: input.originalOrderId ?? null,
    fulfilledAt: null,
  };
}

export async function getOrderByCheckoutSessionId(checkoutSessionId: string): Promise<Order | null> {
  const row = await env().DB.prepare('SELECT * FROM orders WHERE checkout_session_id = ?').bind(checkoutSessionId).first();
  if (!row) return null;
  return mapOrder(row);
}

export async function getOrderById(id: string): Promise<Order | null> {
  const row = await env().DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
  if (!row) return null;
  return mapOrder(row);
}

export async function bindOrderPayment(checkoutSessionId: string, paymentIntentId: string, settledAmount: number): Promise<void> {
  const result = await env().DB.prepare('UPDATE orders SET payment_intent_id = COALESCE(payment_intent_id, ?), amount = ?, updated_at = ? WHERE checkout_session_id = ? AND (payment_intent_id IS NULL OR payment_intent_id = ?)')
    .bind(paymentIntentId, settledAmount, new Date().toISOString(), checkoutSessionId, paymentIntentId).run();
  if (!result.meta?.changes) throw new Error('order_payment_binding_conflict');
}

export async function getOrderByPaymentIntentId(paymentIntentId: string): Promise<Order | null> {
  const row = await env().DB.prepare('SELECT * FROM orders WHERE payment_intent_id = ?').bind(paymentIntentId).first();
  return row ? mapOrder(row) : null;
}

function resumeSubject(order: Pick<Order, 'sessionId' | 'userId'>): string {
  return order.userId ? `user:${order.userId}` : `session:${order.sessionId}`;
}

async function syncResumeEntitlement(order: Order): Promise<void> {
  if (!['resume', 'report_to_resume_addon'].includes(order.plan)) return;
  const subjectKey = resumeSubject(order);
  // Resolve and write together so a concurrent refund cannot be overwritten by an earlier read.
  await env().DB.prepare(`INSERT INTO resume_usage_ledger (subject_key, entitlement_status, updated_at)
    SELECT ?, IIF(EXISTS(
      SELECT 1 FROM resume_credit_lots lot
      JOIN resume_credit_owners c ON c.grant_id=lot.grant_id AND c.active=1
      JOIN orders o ON o.id=c.order_id
      WHERE lot.subject_key=? AND lot.closed=0 AND o.status IN ('paid','fulfilled') AND o.entitlement='active'
        AND (o.plan='resume' OR (o.plan='report_to_resume_addon' AND EXISTS (
          SELECT 1 FROM orders b WHERE b.id=o.original_order_id AND b.user_id=o.user_id
          AND b.assessment_id=o.assessment_id AND b.plan='report' AND b.status='fulfilled' AND b.entitlement='active'
        )))
    ), 'active', 'revoked'), ?
    ON CONFLICT(subject_key) DO UPDATE SET entitlement_status = excluded.entitlement_status, updated_at = excluded.updated_at WHERE resume_usage_ledger.access_hold=0`)
    .bind(subjectKey, subjectKey, new Date().toISOString()).run();
}

export async function updateOrderFromStripeWebhook(checkoutSessionId: string, stripeStatus: string): Promise<Order | null> {
  const order = await getOrderByCheckoutSessionId(checkoutSessionId);
  if (!order) return null;
  const event: SettlementEvent = stripeStatus === 'complete'
    ? 'checkout_complete'
    : stripeStatus === 'expired'
      ? 'checkout_expired'
      : 'checkout_open';
  const { status, entitlement } = settleOrderState(order.status, order.entitlement, event);
  const now = new Date().toISOString();
  const changed = await env().DB.prepare('UPDATE orders SET status = ?, entitlement = ?, updated_at = ? WHERE id = ? AND status = ? AND entitlement = ?')
    .bind(status, entitlement, now, order.id, order.status, order.entitlement)
    .run();
  if (!changed.meta?.changes) {
    const current = await getOrderById(order.id);
    if (current) await syncResumeEntitlement(current);
    return current;
  }
  const updated = { ...order, status, entitlement, updatedAt: now };
  await syncResumeEntitlement(updated);
  return updated;
}

export async function revokeOrderEntitlement(orderId: string): Promise<void> {
  const order = await getOrderById(orderId);
  if (!order) return;
  const now = new Date().toISOString();
  if (order.plan === 'report_to_resume_addon') {
    await downgradeGrowthUpgrade(orderId);
  } else {
    await env().DB.prepare("UPDATE orders SET entitlement = 'revoked', status = 'refunded', updated_at = ? WHERE id = ?")
      .bind(now, orderId)
      .run();
  }
  await syncResumeEntitlement({ ...order, entitlement: 'revoked', status: 'refunded', updatedAt: now });
}

export async function getStripeCheckoutSessionState(checkoutSessionId: string): Promise<{ status: string; url: string | null } | null> {
  let config;
  try { config = getStripeRuntimeConfig(); } catch { return null; }
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(checkoutSessionId)}`, {
    headers: { Authorization: `Bearer ${config.secretKey}` },
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { status?: string; url?: string | null };
  return typeof data.status === 'string' ? { status: data.status, url: typeof data.url === 'string' ? data.url : null } : null;
}

export async function expireStripeCheckoutSession(checkoutSessionId: string): Promise<boolean> {
  let config;
  try { config = getStripeRuntimeConfig(); } catch { return false; }
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(checkoutSessionId)}/expire`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: '',
  });
  if (!response.ok) return false;
  const data = (await response.json()) as { status?: string };
  return data.status === 'expired';
}

export async function createCheckoutSession(
  plan: Plan,
  assessmentId: string,
  originalOrderId?: string,
  idempotencyKey?: string,
  stableExpiresAt?: number,
): Promise<{ url: string; sessionId: string }> {
  const e = env();
  const config = getStripeRuntimeConfig();
  const priceId = requireStripePrice(config, plan);
  const priceResponse = await fetch(`https://api.stripe.com/v1/prices/${encodeURIComponent(priceId)}`, {
    headers: { Authorization: `Bearer ${config.secretKey}` },
  });
  if (!priceResponse.ok) throw new Error(`stripe_price_lookup_failed_${priceResponse.status}`);
  const price = await priceResponse.json() as Parameters<typeof validateStripePrice>[1];
  validateStripePrice(plan, price, priceId, config.mode);
  const baseUrl = e.BASE_URL || 'https://ai-career-test.chenminjian08.workers.dev';
  const encodedAssessmentId = encodeURIComponent(assessmentId);
  const successUrl = `${baseUrl}/checkout?status=success&session_id={CHECKOUT_SESSION_ID}&assessment_id=${encodedAssessmentId}`;
  const cancelUrl = plan === 'report_to_resume_addon'
    ? `${baseUrl}/workspace?tab=reports&status=cancel`
    : `${baseUrl}/checkout?status=cancel&plan=${plan}&assessment_id=${encodedAssessmentId}`;
  const idempotencyDigest = idempotencyKey
    ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(idempotencyKey)))).map(value => value.toString(16).padStart(2, '0')).join('')
    : null;
  const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(idempotencyDigest ? { 'Idempotency-Key': `checkout-${idempotencyDigest}` } : {}),
    },
    body: new URLSearchParams({
      mode: 'payment',
      'payment_method_types[]': 'card',
      'line_items[0][price]': priceId,
      'line_items[0][quantity]': '1',
      success_url: successUrl,
      cancel_url: cancelUrl,
      'metadata[plan]': plan,
      'metadata[assessment_id]': assessmentId,
      ...(originalOrderId ? { 'metadata[original_order_id]': originalOrderId } : {}),
      ...(plan === 'report_to_resume_addon' ? { expires_at: String(stableExpiresAt || Math.floor(Date.now() / 1000) + 23 * 60 * 60) } : {}),
      // no subscription, no automatic renewal
    }).toString(),
  });
  if (!response.ok) {
    throw new Error(`stripe_checkout_failed_${response.status}`);
  }
  const data = (await response.json()) as { id?: string; url?: string };
  if (!data.id || !data.url) throw new Error('stripe_checkout_invalid_response');
  return { url: data.url, sessionId: data.id };
}

export async function getPendingAddonOrderForEntitlement(userId: string, assessmentId: string): Promise<Order | null> {
  const row = await env().DB.prepare(`
    SELECT * FROM orders
    WHERE user_id = ?
      AND assessment_id = ?
      AND plan = 'report_to_resume_addon'
      AND status = 'checkout_pending'
      AND entitlement = 'pending'
    ORDER BY created_at DESC
    LIMIT 1
  `).bind(userId, assessmentId).first();
  return row ? mapOrder(row) : null;
}

export async function findOrCreateOrderByCheckoutSessionId(
  checkoutSessionId: string,
  plan: Plan,
  sessionId: string,
  userId: string | null,
  assessmentId: string,
  originalOrderId?: string,
): Promise<Order> {
  const existing = await getOrderByCheckoutSessionId(checkoutSessionId);
  if (existing) return existing;
  return createOrder({ checkoutSessionId, plan, sessionId, userId, assessmentId, originalOrderId });
}

function mapOrder(row: unknown): Order {
  const r = row as Record<string, unknown>;
  return {
    id: r.id as string,
    status: r.status as OrderStatus,
    entitlement: r.entitlement as Entitlement,
    plan: r.plan as Plan,
    checkoutSessionId: r.checkout_session_id as string,
    assessmentId: r.assessment_id as string | null,
    sessionId: r.session_id as string,
    userId: r.user_id as string | null,
    amount: r.amount as number,
    currency: r.currency as string,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    originalOrderId: (r.original_order_id as string | null) ?? null,
    fulfilledAt: (r.fulfilled_at as string | null) ?? null,
  };
}

export async function fulfillOrder(orderId: string): Promise<void> {
  const order = await getOrderById(orderId);
  if (!order) return;
  const settled = settleOrderState(order.status, order.entitlement, 'checkout_complete');
  if (settled.entitlement !== 'active') {
    await syncResumeEntitlement({ ...order, ...settled });
    return;
  }
  const now = new Date().toISOString();
  if (order.plan === 'report_to_resume_addon') {
    await reconcileGrowthUpgrade(order.id);
    await syncResumeEntitlement({ ...order, status: 'fulfilled', entitlement: 'active', updatedAt: now });
    return;
  }
  await env().DB.prepare("UPDATE orders SET status = 'fulfilled', entitlement = 'active', fulfilled_at = COALESCE(fulfilled_at, ?), updated_at = ? WHERE id = ? AND status = 'paid' AND entitlement = 'active'")
    .bind(now, now, orderId)
    .run();
  await syncResumeEntitlement({ ...order, status: 'fulfilled', entitlement: 'active', updatedAt: now });
}

export async function orderAllowsAccess(orderId: string, sessionId: string): Promise<boolean> {
  const row = await env().DB.prepare(
    "SELECT 1 FROM orders WHERE id = ? AND session_id = ? AND entitlement = 'active' AND status IN ('paid','fulfilled') LIMIT 1",
  )
    .bind(orderId, sessionId)
    .first();
  return !!row;
}

export async function auditOrderUpdate(orderId: string, action: string, source: string, payload: unknown): Promise<void> {
  const id = generateId('aud');
  const now = new Date().toISOString();
  await env().DB.prepare(
    'INSERT INTO audit_logs (id, entity_type, entity_id, action, source, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, 'order', orderId, action, source, JSON.stringify(payload), now)
    .run();
}
