import Stripe from 'stripe';
import { env } from './env';
import { getOrderByCheckoutSessionId, updateOrderFromStripeWebhook, fulfillOrder, auditOrderUpdate } from './orders';
import { getReportJobByAssessmentId, createReportJob, updateReportJobStatus, generateReportContent } from './reports';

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
  } catch (err) {
    throw new Error(`Webhook signature verification failed: ${(err as Error).message}`);
  }
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const order = await updateOrderFromStripeWebhook(session.id, 'complete');
    if (order) {
      await auditOrderUpdate(order.id, 'webhook_checkout_completed', 'stripe', event);
      await triggerFulfillment(order.id, session.id);
    }
    return { status: 'success', orderId: order?.id || null };
  }
  if (event.type === 'checkout.session.expired') {
    const session = event.data.object as Stripe.Checkout.Session;
    const order = await updateOrderFromStripeWebhook(session.id, 'expired');
    if (order) await auditOrderUpdate(order.id, 'webhook_checkout_expired', 'stripe', event);
    return { status: 'expired', orderId: order?.id || null };
  }
  if (event.type === 'charge.refunded') {
    const charge = event.data.object as Stripe.Charge;
    // refund by checkout session id if available in metadata
    const sessionId = charge.metadata?.checkout_session_id;
    if (!sessionId) return { status: 'ignored', orderId: null };
    const order = await getOrderByCheckoutSessionId(sessionId);
    if (order) {
      await auditOrderUpdate(order.id, 'webhook_refunded', 'stripe', event);
    }
    return { status: 'refunded', orderId: order?.id || null };
  }
  return { status: 'ignored', orderId: null };
}

export async function triggerFulfillment(orderId: string, checkoutSessionId: string): Promise<void> {
  const order = await getOrderByCheckoutSessionId(checkoutSessionId);
  if (!order || order.status !== 'paid') return;
  // If order has assessmentId, queue report job
  if (order.assessmentId) {
    let job = await getReportJobByAssessmentId(order.assessmentId);
    if (!job) {
      job = await createReportJob(order.assessmentId);
    }
    try {
      await updateReportJobStatus(job.id, 'generating', 'Generating report after payment');
      // Fetch assessment data
      const assessmentRow = await env().DB.prepare('SELECT * FROM assessments WHERE id = ?').bind(order.assessmentId).first();
      if (!assessmentRow) throw new Error('assessment_not_found');
      const { r2Key } = await generateReportContent(order.assessmentId, assessmentRow);
      await updateReportJobStatus(job.id, 'ready', 'Report ready', r2Key);
      await fulfillOrder(order.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'generation_failed';
      await updateReportJobStatus(job.id, 'failed', message);
    }
  } else {
    await fulfillOrder(order.id);
  }
}

import { env as envFn } from './env';
