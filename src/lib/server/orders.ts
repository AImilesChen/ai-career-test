import { env } from './env';
import { generateId } from './crypto';

export type OrderStatus = 'checkout_pending' | 'processing' | 'paid' | 'fulfilled' | 'failed' | 'refunded';
export type Entitlement = 'pending' | 'active' | 'revoked';
export type Plan = 'report' | 'resume';

export interface Order {
  id: string;
  status: OrderStatus;
  entitlement: Entitlement;
  plan: Plan;
  checkoutSessionId: string;
  assessmentId: string | null;
  sessionId: string | null;
  userId: string | null;
  amount: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export function checkoutIdentityReady(identity: { userId: string | null; email: string | null }): boolean {
  return Boolean(identity.userId && identity.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email));
}

type OrderQueryDb = { prepare(sql: string): { bind(...values: unknown[]): { first(): Promise<Record<string, unknown> | null> } } };

export async function getActiveOrderForAssessment(
  assessmentId: string,
  identity: { userId: string; sessionId: string },
  checkoutSessionId?: string | null,
  database: OrderQueryDb = env().DB,
): Promise<Order | null> {
  const query = checkoutSessionId
    ? `SELECT * FROM orders
       WHERE checkout_session_id = ? AND assessment_id = ? AND user_id = ?
         AND entitlement = 'active' AND status IN ('paid', 'fulfilled')
       LIMIT 1`
    : `SELECT * FROM orders
       WHERE assessment_id = ? AND user_id = ?
         AND entitlement = 'active' AND status IN ('paid', 'fulfilled')
       ORDER BY created_at DESC LIMIT 1`;
  const values = checkoutSessionId
    ? [checkoutSessionId, assessmentId, identity.userId]
    : [assessmentId, identity.userId];
  const row = await database.prepare(query).bind(...values).first();
  return row ? mapOrder(row) : null;
}

export async function orderHasActiveEntitlement(orderId: string, userId?: string, database: OrderQueryDb = env().DB): Promise<boolean> {
  const sql = userId
    ? "SELECT id FROM orders WHERE id = ? AND user_id = ? AND entitlement = 'active' AND status IN ('paid', 'fulfilled') LIMIT 1"
    : "SELECT id FROM orders WHERE id = ? AND entitlement = 'active' AND status IN ('paid', 'fulfilled') LIMIT 1";
  const row = userId
    ? await database.prepare(sql).bind(orderId, userId).first()
    : await database.prepare(sql).bind(orderId).first();
  return Boolean(row);
}

export async function createOrder(input: {
  checkoutSessionId: string;
  plan: Plan;
  sessionId: string;
  userId: string | null;
  assessmentId?: string;
  amount?: number;
  currency?: string;
}): Promise<Order> {
  const id = generateId('ord');
  const now = new Date().toISOString();
  const plan = input.plan;
  const amount = input.amount ?? (plan === 'report' ? 499 : 999); // cents
  const currency = input.currency || 'usd';
  await env().DB.prepare(
    `INSERT INTO orders (id, checkout_session_id, plan, session_id, user_id, assessment_id, amount, currency, status, entitlement, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'checkout_pending', 'pending', ?, ?)`,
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

export async function updateOrderFromStripeWebhook(checkoutSessionId: string, stripeStatus: string): Promise<Order | null> {
  const order = await getOrderByCheckoutSessionId(checkoutSessionId);
  if (!order) return null;
  let status: OrderStatus = order.status;
  let entitlement: Entitlement = order.entitlement;
  if (stripeStatus === 'complete') {
    status = 'paid';
    entitlement = 'active';
  } else if (stripeStatus === 'expired') {
    status = 'failed';
    entitlement = 'revoked';
  } else if (stripeStatus === 'open') {
    status = 'checkout_pending';
  }
  const now = new Date().toISOString();
  await env().DB.prepare('UPDATE orders SET status = ?, entitlement = ?, updated_at = ? WHERE id = ?')
    .bind(status, entitlement, now, order.id)
    .run();
  return { ...order, status, entitlement, updatedAt: now };
}

export async function revokeOrderEntitlement(orderId: string): Promise<void> {
  const now = new Date().toISOString();
  await env().DB.prepare("UPDATE orders SET entitlement = 'revoked', status = 'refunded', updated_at = ? WHERE id = ?")
    .bind(now, orderId)
    .run();
}

export async function createCheckoutSession(plan: Plan, assessmentId: string): Promise<{ url: string; sessionId: string }> {
  const e = env();
  if (!e.STRIPE_TEST_SECRET_KEY) throw new Error('stripe_not_configured');
  const priceId = plan === 'report' ? e.STRIPE_TEST_PRICE_REPORT : e.STRIPE_TEST_PRICE_RESUME;
  if (!priceId) throw new Error('stripe_price_not_configured');
  const baseUrl = e.BASE_URL || 'https://ai-career-test.chenminjian08.workers.dev';
  const encodedAssessmentId = encodeURIComponent(assessmentId);
  const successUrl = `${baseUrl}/checkout?status=success&session_id={CHECKOUT_SESSION_ID}&assessment_id=${encodedAssessmentId}`;
  const cancelUrl = `${baseUrl}/pricing?assessment_id=${encodedAssessmentId}`;
  const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${e.STRIPE_TEST_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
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
      // no subscription, no automatic renewal
    }).toString(),
  });
  if (!response.ok) {
    const err = await response.text().catch(() => 'unknown');
    throw new Error(`Stripe checkout failed: ${response.status} ${err}`);
  }
  const data = (await response.json()) as { id: string; url: string };
  return { url: data.url, sessionId: data.id };
}

export async function findOrCreateOrderByCheckoutSessionId(
  checkoutSessionId: string,
  plan: Plan,
  sessionId: string,
  userId: string | null,
  assessmentId: string,
): Promise<Order> {
  const existing = await getOrderByCheckoutSessionId(checkoutSessionId);
  if (existing) return existing;
  return createOrder({ checkoutSessionId, plan, sessionId, userId, assessmentId });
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
    sessionId: r.session_id as string | null,
    userId: r.user_id as string | null,
    amount: r.amount as number,
    currency: r.currency as string,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

export async function fulfillOrder(orderId: string): Promise<void> {
  const now = new Date().toISOString();
  await env().DB.prepare("UPDATE orders SET status = 'fulfilled', entitlement = 'active', updated_at = ? WHERE id = ?")
    .bind(now, orderId)
    .run();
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
