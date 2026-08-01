-- P2-Foundation paid truth source. Aggregate-only: no user, session, assessment,
-- order, checkout-session, payment-intent, or webhook identifiers are selected.
-- Run against D1. Stripe is Test/Sandbox for the current release.

-- Daily order state by distinct product contract.
SELECT
  substr(created_at, 1, 10) AS day,
  plan,
  status,
  entitlement,
  refund_status,
  COUNT(*) AS orders,
  SUM(amount) AS amount_minor_units
FROM orders
GROUP BY 1, 2, 3, 4, 5
ORDER BY day DESC, plan, status;

-- Webhook processing health by event type and state.
SELECT
  substr(created_at, 1, 10) AS day,
  event_type,
  status,
  COUNT(*) AS events
FROM stripe_webhook_events
GROUP BY 1, 2, 3
ORDER BY day DESC, event_type, status;

-- Integrity failures must return zero rows before a paid chain is accepted.
SELECT
  plan,
  status,
  entitlement,
  refund_status,
  COUNT(*) AS invalid_rows
FROM orders
WHERE
  (status = 'fulfilled' AND entitlement <> 'active')
  OR (status = 'refunded' AND (refund_status <> 'refunded' OR entitlement <> 'revoked'))
  OR (status IN ('checkout_pending', 'processing', 'failed') AND entitlement = 'active')
GROUP BY plan, status, entitlement, refund_status;

-- Refunded Test/Sandbox chains must have processed completion and refund webhooks.
SELECT
  o.plan,
  o.status,
  o.entitlement,
  o.refund_status,
  COUNT(*) AS orders,
  SUM(CASE WHEN EXISTS (
    SELECT 1 FROM stripe_webhook_events e
    WHERE e.order_id = o.id AND e.event_type = 'checkout.session.completed' AND e.status = 'processed'
  ) THEN 1 ELSE 0 END) AS with_completed_webhook,
  SUM(CASE WHEN EXISTS (
    SELECT 1 FROM stripe_webhook_events e
    WHERE e.order_id = o.id AND e.event_type = 'charge.refunded' AND e.status = 'processed'
  ) THEN 1 ELSE 0 END) AS with_refunded_webhook
FROM orders o
WHERE o.status = 'refunded'
GROUP BY o.plan, o.status, o.entitlement, o.refund_status;

-- Fulfilled test-chain evidence requires a processed webhook linked to the order.
SELECT
  o.plan,
  COUNT(*) AS fulfilled_orders,
  SUM(CASE WHEN EXISTS (
    SELECT 1 FROM stripe_webhook_events e
    WHERE e.order_id = o.id AND e.status = 'processed'
  ) THEN 1 ELSE 0 END) AS with_processed_webhook
FROM orders o
WHERE o.status = 'fulfilled' AND o.entitlement = 'active'
GROUP BY o.plan;
