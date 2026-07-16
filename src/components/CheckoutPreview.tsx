'use client';

import { useEffect, useRef, useState } from 'react';
import { trackCareerEvent } from '@/lib/analytics';
import { CONSENT_CHANGE_EVENT } from '@/lib/consent';
import { api, ApiError, type Order } from '@/lib/api';

const plans = {
  report: { name: 'Full Career Report', price: '$4.99' },
  resume: { name: 'Resume Direction Pack', price: '$9.99' },
} as const;

export function CheckoutPreview({
  initial,
  assessmentId,
  checkoutSessionId,
  returnStatus,
}: {
  initial: string;
  assessmentId: string;
  checkoutSessionId?: string;
  returnStatus?: string;
}) {
  const valid = initial === 'resume' ? 'resume' : 'report';
  const [plan, setPlan] = useState<keyof typeof plans>(valid);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [order, setOrder] = useState<Order | null>(null);
  const confirmedOrderRef = useRef<string | null>(null);
  const [message, setMessage] = useState(returnStatus === 'cancel' ? 'Checkout was cancelled. No entitlement was created by this page.' : '');

  async function refreshOrder() {
    if (!checkoutSessionId) return;
    setState('loading');
    setMessage('Verifying payment and webhook status with the secure service…');
    try {
      const verified = await api.getOrderByCheckoutSession(checkoutSessionId);
      setOrder(verified);
      setMessage('');
      setState('idle');
    } catch (error) {
      setState('failed');
      setMessage(error instanceof Error ? error.message : 'Order status could not be verified.');
    }
  }

  useEffect(() => {
    if (checkoutSessionId) void refreshOrder();
    else if (returnStatus === 'success') {
      setState('failed');
      setMessage('The checkout return is missing a session reference. No paid state is assumed.');
    }
    // The session reference only identifies the lookup; the backend remains authoritative.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutSessionId, returnStatus]);

  useEffect(() => {
    if (!order || order.entitlement !== 'active' || !['paid', 'fulfilled'].includes(order.status)) return;
    const storageKey = `aict-purchase-confirmed:${order.id}`;
    const sendOnce = () => {
      if (confirmedOrderRef.current === order.id) return;
      try {
        if (localStorage.getItem(storageKey) === '1') {
          confirmedOrderRef.current = order.id;
          return;
        }
      } catch {
        // Storage can be unavailable in hardened browser modes; in-memory dedupe still applies.
      }
      if (trackCareerEvent('purchase_confirmed', { plan: order.plan })) {
        confirmedOrderRef.current = order.id;
        try { localStorage.setItem(storageKey, '1'); } catch { /* in-memory dedupe remains */ }
      }
    };
    sendOnce();
    window.addEventListener(CONSENT_CHANGE_EVENT, sendOnce);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, sendOnce);
  }, [order]);

  async function continueToPayment() {
    if (!assessmentId) {
      setState('failed');
      setMessage('Complete the career test before purchasing a report.');
      return;
    }
    setState('loading');
    setMessage('');
    trackCareerEvent('checkout_start', { plan });
    try {
      const checkout = await api.createCheckout(plan, assessmentId);
      window.location.assign(checkout.url);
    } catch (error) {
      setState('failed');
      if (error instanceof ApiError && error.status === 401) {
        setMessage('Google sign-in is required before payment. Redirecting…');
        window.location.assign(api.googleAuthUrl(window.location.href));
      } else if (error instanceof ApiError && error.status === 403) {
        setMessage('This assessment does not belong to your session. Start a new test before checkout.');
      } else {
        setMessage(error instanceof Error ? error.message : 'Secure checkout is unavailable.');
      }
    }
  }

  const orderCopy = order
    ? order.status === 'fulfilled'
      ? 'Payment and entitlement are confirmed. Your report is available from your result page.'
      : order.status === 'refunded'
        ? 'This order was refunded and its entitlement is revoked.'
        : order.status === 'failed'
          ? 'Payment failed. No active entitlement was granted.'
          : order.status === 'paid'
            ? 'Payment is confirmed. Your PDF is being prepared; open the result page to see generation and email delivery status.'
            : 'The webhook-backed order is still processing. Refresh before expecting access.'
    : '';

  return (
    <div className="checkout-grid">
      <section>
        <h1>Review your report option</h1>
        {order && (
          <div className="notice" role="status">
            <strong>Verified order status: {order.status}</strong>
            <p>{orderCopy}</p>
            <p>Entitlement: {order.entitlement}</p>
          </div>
        )}
        {order?.assessmentId && order.entitlement === 'active' && ['paid', 'fulfilled'].includes(order.status) && (
          <p><a className="btn btn-primary" href={`/results/${encodeURIComponent(order.assessmentId)}?checkout_session_id=${encodeURIComponent(checkoutSessionId || '')}`}>Open your report and delivery status</a></p>
        )}
        <div className="choice-list" role="radiogroup" aria-label="Report option">
          {Object.entries(plans).map(([id, selectedPlan]) => (
            <label className={`choice ${plan === id ? 'selected' : ''}`} key={id}>
              <input type="radio" name="checkout-plan" checked={plan === id} onChange={() => setPlan(id as keyof typeof plans)} />
              <span>{selectedPlan.name}</span><strong>{selectedPlan.price}</strong>
            </label>
          ))}
        </div>
        <div className="notice"><strong>Stripe Test secure checkout</strong><p>Payment starts only after the service creates a provider-hosted test checkout session. Card details are never collected on this page. URL parameters never grant paid access.</p></div>
        {message && <p role="alert" className="error">{message}</p>}
        {checkoutSessionId ? (
          <button className="btn btn-secondary" disabled={state === 'loading'} onClick={refreshOrder}>{state === 'loading' ? 'Verifying…' : 'Refresh verified order status'}</button>
        ) : (
          <button className="btn btn-primary" disabled={state === 'loading'} onClick={continueToPayment}>{state === 'loading' ? 'Opening secure checkout…' : state === 'failed' ? 'Try secure checkout again' : 'Continue to secure checkout'}</button>
        )}
      </section>
      <aside className="panel order-summary"><p className="eyebrow">Order summary</p><h2>{plans[plan].name}</h2><div className="summary-line"><span>Digital report</span><strong>{plans[plan].price}</strong></div><div className="summary-line"><span>Tax</span><span>Included</span></div><div className="summary-line total"><span>Total</span><strong>{plans[plan].price}</strong></div><p className="muted">One-time purchase. No automatic renewal.</p></aside>
    </div>
  );
}
