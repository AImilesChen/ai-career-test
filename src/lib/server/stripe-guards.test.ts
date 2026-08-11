import { describe, expect, it } from 'vitest';
import { assertStripeSecretMode, validateCheckoutSettlement, validateFullChargeRefund, validateStripePrice } from './stripe-guards';

const order = {
  plan: 'report' as const,
  amount: 999,
  currency: 'usd',
  assessmentId: 'ast-1',
  originalOrderId: null,
};

const session = {
  mode: 'payment',
  payment_status: 'paid',
  amount_subtotal: 999,
  amount_total: 999,
  total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
  currency: 'usd',
  livemode: false,
  metadata: { plan: 'report', assessment_id: 'ast-1' },
};

const lineItems = [{ quantity: 1, price: { id: 'price_report' } }];

describe('Stripe commercial guards', () => {
  it('accepts only a secret matching the configured Stripe mode', () => {
    expect(() => assertStripeSecretMode('sk_test_example', 'test')).not.toThrow();
    expect(() => assertStripeSecretMode('sk_live_example', 'test')).toThrow('stripe_secret_mode_mismatch');
    expect(() => assertStripeSecretMode('not-a-stripe-secret', 'test')).toThrow('stripe_secret_mode_unknown');
  });

  it('accepts the exact active one-time USD Price for the plan and mode', () => {
    expect(() => validateStripePrice('report', {
      id: 'price_report', active: true, type: 'one_time', unit_amount: 999, currency: 'usd', livemode: false,
    }, 'price_report', 'test')).not.toThrow();
  });

  it.each([
    ['wrong price', { id: 'price_other' }, 'stripe_price_id_mismatch'],
    ['inactive', { active: false }, 'stripe_price_inactive'],
    ['recurring', { type: 'recurring' }, 'stripe_price_type_mismatch'],
    ['wrong amount', { unit_amount: 1000 }, 'stripe_price_amount_mismatch'],
    ['wrong currency', { currency: 'eur' }, 'stripe_price_currency_mismatch'],
    ['wrong mode', { livemode: true }, 'stripe_price_mode_mismatch'],
  ])('rejects %s before creating Checkout', (_label, change, code) => {
    expect(() => validateStripePrice('report', {
      id: 'price_report', active: true, type: 'one_time', unit_amount: 999, currency: 'usd', livemode: false, ...change,
    }, 'price_report', 'test')).toThrow(code);
  });

  it('accepts a paid Checkout settlement matching the local order and configured Price', () => {
    expect(() => validateCheckoutSettlement(order, session, lineItems, 'price_report', 'test')).not.toThrow();
  });

  it('accepts an exact Stripe discount while preserving the configured Price subtotal', () => {
    expect(() => validateCheckoutSettlement(order, {
      ...session,
      amount_total: 100,
      total_details: { amount_discount: 899, amount_shipping: 0, amount_tax: 0 },
    }, lineItems, 'price_report', 'test')).not.toThrow();
  });

  it.each([
    ['unpaid', { session: { payment_status: 'unpaid' } }, 'stripe_checkout_unpaid'],
    ['subscription mode', { session: { mode: 'subscription' } }, 'stripe_checkout_mode_mismatch'],
    ['wrong amount', { session: { amount_total: 1999 } }, 'stripe_checkout_amount_mismatch'],
    ['wrong subtotal', { session: { amount_subtotal: 100 } }, 'stripe_checkout_subtotal_mismatch'],
    ['unexplained discount', { session: { amount_total: 100 } }, 'stripe_checkout_amount_mismatch'],
    ['shipping charge', { session: { total_details: { amount_discount: 0, amount_shipping: 100, amount_tax: 0 } } }, 'stripe_checkout_shipping_mismatch'],
    ['tax charge', { session: { total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 100 } } }, 'stripe_checkout_tax_mismatch'],
    ['wrong currency', { session: { currency: 'eur' } }, 'stripe_checkout_currency_mismatch'],
    ['wrong environment', { session: { livemode: true } }, 'stripe_checkout_environment_mismatch'],
    ['wrong plan metadata', { session: { metadata: { plan: 'resume', assessment_id: 'ast-1' } } }, 'stripe_checkout_plan_mismatch'],
    ['wrong assessment metadata', { session: { metadata: { plan: 'report', assessment_id: 'ast-other' } } }, 'stripe_checkout_assessment_mismatch'],
    ['wrong original order metadata', { session: { metadata: { plan: 'report', assessment_id: 'ast-1', original_order_id: 'ord-other' } } }, 'stripe_checkout_original_order_mismatch'],
    ['wrong Price', { lines: [{ quantity: 1, price: { id: 'price_other' } }] }, 'stripe_checkout_price_mismatch'],
    ['wrong quantity', { lines: [{ quantity: 2, price: { id: 'price_report' } }] }, 'stripe_checkout_quantity_mismatch'],
    ['multiple lines', { lines: [...lineItems, ...lineItems] }, 'stripe_checkout_line_count_mismatch'],
  ])('rejects %s before activating entitlement', (_label, change, code) => {
    const changed = change as { session?: Partial<typeof session>; lines?: typeof lineItems };
    expect(() => validateCheckoutSettlement(
      order,
      { ...session, ...(changed.session || {}) },
      changed.lines || lineItems,
      'price_report',
      'test',
    )).toThrow(code);
  });

  it('accepts only a full USD refund in the configured environment', () => {
    expect(() => validateFullChargeRefund(order, { refunded: true, amount_refunded: 999, currency: 'usd', livemode: false }, 'test')).not.toThrow();
  });

  it.each([
    ['partial refund', { refunded: false, amount_refunded: 100 }, 'stripe_refund_not_full'],
    ['wrong amount', { amount_refunded: 998 }, 'stripe_refund_amount_mismatch'],
    ['wrong currency', { currency: 'eur' }, 'stripe_refund_currency_mismatch'],
    ['wrong environment', { livemode: true }, 'stripe_refund_environment_mismatch'],
  ])('rejects %s before revoking entitlement', (_label, change, code) => {
    expect(() => validateFullChargeRefund(order, {
      refunded: true, amount_refunded: 999, currency: 'usd', livemode: false, ...change,
    }, 'test')).toThrow(code);
  });
});
