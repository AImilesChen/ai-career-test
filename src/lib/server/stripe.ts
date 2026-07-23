import Stripe from 'stripe';
import { env } from './env';
import {
  auditOrderUpdate,
  fulfillOrder,
  getOrderByCheckoutSessionId,
  revokeOrderEntitlement,
  updateOrderFromStripeWebhook,
} from './orders';
import {
  createReportJob,
  getReportJobByAssessmentId,
  processReportJob,
  revokeReportAccess,
} from './reports';
import { beginWebhookEvent, finishWebhookEvent } from './webhook-events';

let stripeClient: Stripe | null = null;

export function getStripeClient(): Stripe {
  if (!env().STRIPE_TEST_SECRET_KEY) throw new Error('stripe_not_configured');
  if (!stripeClient) {
    stripeClient = new Stripe(env().STRIPE_TEST_SECRET_KEY!, {
      apiVersion: '2025-08-27.basil' as Stripe.LatestApiVersion,
      httpClient: Stripe.createFetchHttpClient(),
    });
  }
  return stripeClient;
}

export async function handleStripeWebhook(payload: string, signature: string): Promise<{ status: string; orderId: string | null }> {
  const e = env();
  if (!e.STRIPE_TEST_WEBHOOK_SECRET) throw new Error('stripe_webhook_secret_not_configured');
  const stripe = getStripeClient();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, e.STRIPE_TEST_WEBHOOK_SECRET);
  } catch (error) {
    throw new Error(`Webhook signature verification failed: ${(error as Error).message}`);
  }

  const claimed = await beginWebhookEvent(e.DB, event.id, event.type);
  if (!claimed) return { status: 'duplicate', orderId: null };
  try {
    const result = await processStripeEvent(stripe, event);
    await finishWebhookEvent(e.DB, event.id, 'processed', result.orderId);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : 'webhook_processing_failed';
    await finishWebhookEvent(e.DB, event.id, 'failed', null, message);
    throw error;
  }
}

async function processStripeEvent(stripe: Stripe, event: Stripe.Event): Promise<{ status: string; orderId: string | null }> {
  const safeAudit = { eventId: event.id, eventType: event.type };
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.payment_status !== 'paid') return { status: 'ignored_unpaid', orderId: null };
    const order = await updateOrderFromStripeWebhook(session.id, 'complete');
    if (order) {
      await auditOrderUpdate(order.id, 'webhook_checkout_completed', 'stripe', safeAudit);
      await triggerFulfillment(order.id, session.id);
    }
    return { status: 'success', orderId: order?.id || null };
  }
  if (event.type === 'checkout.session.expired') {
    const session = event.data.object as Stripe.Checkout.Session;
    const order = await updateOrderFromStripeWebhook(session.id, 'expired');
    if (order) await auditOrderUpdate(order.id, 'webhook_checkout_expired', 'stripe', safeAudit);
    return { status: 'expired', orderId: order?.id || null };
  }
  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    let charge: Stripe.Charge;
    if (event.type === 'charge.refunded') {
      charge = event.data.object as Stripe.Charge;
    } else {
      const dispute = event.data.object as Stripe.Dispute;
      charge = typeof dispute.charge === 'string' ? await stripe.charges.retrieve(dispute.charge) : dispute.charge;
    }
    let sessionId = charge.metadata?.checkout_session_id || null;
    const paymentIntent = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
    if (!sessionId && paymentIntent) {
      const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntent, limit: 1 });
      sessionId = sessions.data[0]?.id || null;
    }
    if (!sessionId) return { status: 'ignored', orderId: null };
    const order = await getOrderByCheckoutSessionId(sessionId);
    if (order) {
      await revokeOrderEntitlement(order.id);
      if (order.assessmentId) await revokeReportAccess(order.assessmentId);
      const action = event.type === 'charge.refunded' ? 'webhook_refunded' : 'webhook_dispute_opened';
      await auditOrderUpdate(order.id, action, 'stripe', safeAudit);
    }
    return { status: event.type === 'charge.refunded' ? 'refunded' : 'disputed', orderId: order?.id || null };
  }
  return { status: 'ignored', orderId: null };
}

export async function triggerFulfillment(orderId: string, checkoutSessionId: string): Promise<void> {
  const order = await getOrderByCheckoutSessionId(checkoutSessionId);
  if (!order || order.id !== orderId || order.status !== 'paid') return;
  if (!order.assessmentId) {
    await fulfillOrder(order.id);
    return;
  }

  let job = await getReportJobByAssessmentId(order.assessmentId);
  if (!job) job = await createReportJob(order.assessmentId);
  try {
    const completed = await processReportJob(job);
    if (completed.status === 'ready') await fulfillOrder(order.id);
  } catch {
    // The report job stores the bounded failure reason and remains retryable.
  }
}
