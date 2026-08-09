import { describe, expect, it } from 'vitest';
import { classifyStripeRefund, refundTransition, type RefundState } from './refund-state';

describe('refund state machine', () => {
  it.each([
    ['none', 'queue', 'pending'],
    ['failed', 'queue', 'pending'],
    ['pending', 'claim', 'processing'],
    ['failed', 'claim', 'processing'],
    ['processing', 'stripe_pending', 'processing'],
    ['processing', 'stripe_succeeded', 'refunded'],
    ['processing', 'failure', 'failed'],
    ['pending', 'manual_action', 'manual_action'],
    ['refunded', 'failure', 'refunded'],
    ['refunded', 'queue', 'refunded'],
  ] as Array<[RefundState, Parameters<typeof refundTransition>[1], RefundState]>)('%s + %s -> %s', (from, event, to) => {
    expect(refundTransition(from, event)).toBe(to);
  });

  it('classifies only Stripe pending and succeeded responses as accepted', () => {
    expect(classifyStripeRefund({ id: 're_1', status: 'pending' })).toEqual({ id: 're_1', state: 'processing' });
    expect(classifyStripeRefund({ id: 're_2', status: 'succeeded' })).toEqual({ id: 're_2', state: 'refunded' });
    expect(() => classifyStripeRefund({ id: 're_3', status: 'failed' })).toThrow('stripe_refund_failed');
    expect(() => classifyStripeRefund({ status: 'succeeded' })).toThrow('stripe_refund_invalid_response');
  });
});
