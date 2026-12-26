import Stripe from 'stripe';
import { proEvent } from './career-billing';
import { env } from './env';
import {
  auditOrderUpdate,
  fulfillOrder,
  getOrderByCheckoutSessionId,
  revokeOrderEntitlement,
  updateOrderFromStripeWebhook,
  bindOrderPayment,
  getOrderByPaymentIntentId,
} from './orders';
import {
  createReportJob,
  getReportJobByOrderId,
  revokeReportAccess,
} from './reports';
import { beginWebhookEvent, finishWebhookEvent } from './webhook-events';
import { enqueueDependentRefunds, getAddonEligibility, processRefundOutbox, recordIneligibleAddonPayment } from './commerce-remediation';
import { revokeCoachForOrder } from './coach-revocation';
import { getStripeRuntimeConfig, requireStripePrice } from './stripe-config';
import { validateCheckoutSettlement, validateFullChargeRefund } from './stripe-guards';

let stripeClient: Stripe | null = null;
let stripeClientKey: string | null = null;

export function getStripeClient(): Stripe {
  const config = getStripeRuntimeConfig();
  if (!stripeClient || stripeClientKey !== config.secretKey) {
    stripeClient = new Stripe(config.secretKey, {
      apiVersion: '2025-08-27.basil' as Stripe.LatestApiVersion,
      httpClient: Stripe.createFetchHttpClient(),
    });
    stripeClientKey = config.secretKey;
  }
  return stripeClient;
}

export async function handleStripeWebhook(payload: string, signature: string): Promise<{ status: string; orderId: string | null }> {
  const e = env();
  const config = getStripeRuntimeConfig();
  if (!config.webhookSecret) throw new Error('stripe_webhook_secret_not_configured');
  const stripe = getStripeClient();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(payload, signature, config.webhookSecret, undefined, Stripe.createSubtleCryptoProvider());
  } catch (error) {
    throw new Error(`Webhook signature verification failed: ${(error as Error).message}`);
  }

  if (e.CAREER_PRO_SANDBOX === '1' && config.mode === 'test' && event.livemode !== false) {
    throw new Error('sandbox_event_required');
  }
  if (config.mode === 'live' && event.livemode !== true) throw Error('live_event_required');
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
  if(await proEvent(stripe,event))return {status:'subscription',orderId:null};
  const safeAudit = { eventId: event.id, eventType: event.type };
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.payment_status !== 'paid') return { status: 'ignored_unpaid', orderId: null };
    const pendingOrder = await getOrderByCheckoutSessionId(session.id);
    if (!pendingOrder) throw new Error('stripe_checkout_order_not_found');
    const config = getStripeRuntimeConfig();
    const lineItems = await stripe.checkout.sessions.listLineItems(session.id, { limit: 2 });
    validateCheckoutSettlement(
      pendingOrder,
      session,
      lineItems.data,
      requireStripePrice(config, pendingOrder.plan),
      config.mode,
    );
    const paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
    if (!paymentIntentId) throw new Error('paid_session_missing_payment_relation');
    if (typeof session.amount_total !== 'number') throw new Error('paid_session_missing_amount');
    await bindOrderPayment(session.id, paymentIntentId, session.amount_total);
    // A second Stripe event ID may describe a previously settled session.
    // Never recheck an upgrade against its own grant or reopen a revoked order.
    if (pendingOrder.entitlement === 'revoked' || pendingOrder.status === 'refunded' || pendingOrder.status === 'fulfilled') {
      return { status: 'already_settled', orderId: pendingOrder.id };
    }
    if (pendingOrder.status === 'paid' && pendingOrder.entitlement === 'active') {
      await triggerFulfillment(pendingOrder.id, session.id);
      return { status: 'success', orderId: pendingOrder.id };
    }
    if (pendingOrder?.plan === 'report_to_resume_addon') {
      const eligibility = pendingOrder.userId && pendingOrder.assessmentId && pendingOrder.originalOrderId
        ? await getAddonEligibility(pendingOrder.userId, pendingOrder.assessmentId, pendingOrder.originalOrderId)
        : { eligible: false as const, code: 'ORIGINAL_ORDER_NOT_FOUND' as const };
      if (!eligibility.eligible) {
        await recordIneligibleAddonPayment(pendingOrder.id, `addon_paid_${eligibility.code.toLowerCase()}`);
        await processRefundOutbox(pendingOrder.id);
        await auditOrderUpdate(pendingOrder.id, 'webhook_addon_ineligible_refund', 'stripe', {
          ...safeAudit,
          reason: eligibility.code,
        });
        return { status: 'refund_queued', orderId: pendingOrder.id };
      }
    }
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
    const paymentIntent = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
    if (!paymentIntent) return { status: 'ignored', orderId: null };
    const order = await getOrderByPaymentIntentId(paymentIntent);
    if (order) {
      if (event.type === 'charge.refunded') validateFullChargeRefund(order, charge, getStripeRuntimeConfig().mode);
      await revokeOrderEntitlement(order.id);
      if (event.type === 'charge.refunded') {
        const refundedAt = new Date().toISOString();
        await env().DB.batch([
          env().DB.prepare("UPDATE orders SET refund_status='refunded', updated_at=? WHERE id=?").bind(refundedAt, order.id),
          env().DB.prepare("UPDATE refund_outbox SET status='refunded', updated_at=? WHERE order_id=? AND status!='refunded'").bind(refundedAt, order.id),
        ]);
      }
      if (order.plan === 'report' || order.plan === 'resume') {
        if (order.plan === 'report') await enqueueDependentRefunds(order.id);
        if (order.assessmentId) {
          await revokeReportAccess(order.id);
          await revokeCoachForOrder(order.id);
        }
      }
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
  if (!['report', 'resume'].includes(order.plan)) {
    await fulfillOrder(order.id);
    return;
  }
  if (!order.assessmentId) throw new Error('paid_order_assessment_missing');

  // Acknowledge the signed payment once the durable work item exists.
  // The return page or scheduled worker can claim it, even if the buyer closes the tab.
  const existing = await getReportJobByOrderId(order.id);
  if (existing?.assessmentId === order.assessmentId && existing.status === 'ready' && existing.r2Key) {
    await fulfillOrder(order.id);
  } else if (!existing && order.entitlement === 'active') {
    try {
      await createReportJob(order.assessmentId, order.id, true);
    } catch (error) {
      // Two distinct Stripe delivery IDs can race on the same unique order.
      if ((await getReportJobByOrderId(order.id))?.assessmentId !== order.assessmentId) throw error;
    }
  }
}
