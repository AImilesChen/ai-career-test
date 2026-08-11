export type Plan = 'report' | 'resume' | 'report_to_resume_addon';
export type StripeMode = 'test' | 'live';

export const PLAN_AMOUNTS: Readonly<Record<Plan, number>> = {
  report: 999,
  resume: 1999,
  report_to_resume_addon: 1000,
};

export const PLAN_CURRENCY = 'usd';

function fail(code: string): never {
  throw new Error(code);
}

export function assertStripeSecretMode(secret: string, mode: StripeMode): void {
  if (!secret.startsWith('sk_test_') && !secret.startsWith('sk_live_')) fail('stripe_secret_mode_unknown');
  if ((mode === 'test' && !secret.startsWith('sk_test_')) || (mode === 'live' && !secret.startsWith('sk_live_'))) {
    fail('stripe_secret_mode_mismatch');
  }
}

export function stripeModeIsLive(mode: StripeMode): boolean {
  return mode === 'live';
}

type PriceShape = {
  id?: string;
  active?: boolean;
  type?: string;
  unit_amount?: number | null;
  currency?: string;
  livemode?: boolean;
};

export function validateStripePrice(plan: Plan, price: PriceShape, expectedPriceId: string, mode: StripeMode): void {
  if (price.id !== expectedPriceId) fail('stripe_price_id_mismatch');
  if (price.active !== true) fail('stripe_price_inactive');
  if (price.type !== 'one_time') fail('stripe_price_type_mismatch');
  if (price.unit_amount !== PLAN_AMOUNTS[plan]) fail('stripe_price_amount_mismatch');
  if (price.currency?.toLowerCase() !== PLAN_CURRENCY) fail('stripe_price_currency_mismatch');
  if (price.livemode !== stripeModeIsLive(mode)) fail('stripe_price_mode_mismatch');
}

type OrderShape = {
  plan: Plan;
  amount: number;
  currency: string;
  assessmentId: string | null;
  originalOrderId: string | null;
};

type CheckoutShape = {
  mode?: string | null;
  payment_status?: string | null;
  amount_subtotal?: number | null;
  amount_total?: number | null;
  total_details?: {
    amount_discount?: number | null;
    amount_shipping?: number | null;
    amount_tax?: number | null;
  } | null;
  currency?: string | null;
  livemode?: boolean;
  metadata?: Record<string, string> | null;
};

type LineItemShape = {
  quantity?: number | null;
  price?: string | { id?: string } | null;
};

export function validateCheckoutSettlement(
  order: OrderShape,
  session: CheckoutShape,
  lineItems: LineItemShape[],
  expectedPriceId: string,
  mode: StripeMode,
): void {
  if (session.payment_status !== 'paid') fail('stripe_checkout_unpaid');
  if (session.mode !== 'payment') fail('stripe_checkout_mode_mismatch');
  const listAmount = PLAN_AMOUNTS[order.plan];
  if (session.amount_subtotal !== listAmount) fail('stripe_checkout_subtotal_mismatch');
  const discount = session.total_details?.amount_discount ?? 0;
  const shipping = session.total_details?.amount_shipping ?? 0;
  const tax = session.total_details?.amount_tax ?? 0;
  if (shipping !== 0) fail('stripe_checkout_shipping_mismatch');
  if (tax !== 0) fail('stripe_checkout_tax_mismatch');
  if (discount < 0 || discount >= listAmount || session.amount_total !== listAmount - discount) fail('stripe_checkout_amount_mismatch');
  if (order.amount !== listAmount && order.amount !== session.amount_total) fail('stripe_checkout_amount_mismatch');
  if (session.currency?.toLowerCase() !== order.currency.toLowerCase() || order.currency.toLowerCase() !== PLAN_CURRENCY) fail('stripe_checkout_currency_mismatch');
  if (session.livemode !== stripeModeIsLive(mode)) fail('stripe_checkout_environment_mismatch');
  if (session.metadata?.plan !== order.plan) fail('stripe_checkout_plan_mismatch');
  if (session.metadata?.assessment_id !== order.assessmentId) fail('stripe_checkout_assessment_mismatch');
  const expectedOriginal = order.originalOrderId || undefined;
  const receivedOriginal = session.metadata?.original_order_id || undefined;
  if (receivedOriginal !== expectedOriginal) fail('stripe_checkout_original_order_mismatch');
  if (lineItems.length !== 1) fail('stripe_checkout_line_count_mismatch');
  if (lineItems[0]?.quantity !== 1) fail('stripe_checkout_quantity_mismatch');
  const linePriceId = typeof lineItems[0]?.price === 'string' ? lineItems[0].price : lineItems[0]?.price?.id;
  if (linePriceId !== expectedPriceId) fail('stripe_checkout_price_mismatch');
}

type RefundedChargeShape = {
  refunded?: boolean;
  amount_refunded?: number;
  currency?: string | null;
  livemode?: boolean;
};

export function validateFullChargeRefund(order: Pick<OrderShape, 'amount' | 'currency'>, charge: RefundedChargeShape, mode: StripeMode): void {
  if (charge.refunded !== true) fail('stripe_refund_not_full');
  if (charge.amount_refunded !== order.amount) fail('stripe_refund_amount_mismatch');
  if (charge.currency?.toLowerCase() !== order.currency.toLowerCase() || order.currency.toLowerCase() !== PLAN_CURRENCY) fail('stripe_refund_currency_mismatch');
  if (charge.livemode !== stripeModeIsLive(mode)) fail('stripe_refund_environment_mismatch');
}
