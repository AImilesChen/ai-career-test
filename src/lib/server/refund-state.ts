export type RefundState = 'none' | 'pending' | 'processing' | 'failed' | 'manual_action' | 'refunded';
export type RefundEvent = 'queue' | 'claim' | 'stripe_pending' | 'stripe_succeeded' | 'failure' | 'manual_action' | 'webhook_refunded';

export function refundTransition(state: RefundState, event: RefundEvent): RefundState {
  if (state === 'refunded') return 'refunded';
  if (event === 'webhook_refunded' || event === 'stripe_succeeded') return 'refunded';
  if (event === 'manual_action') return 'manual_action';
  if (event === 'failure') return 'failed';
  if (event === 'stripe_pending') return 'processing';
  if (event === 'claim' && (state === 'pending' || state === 'failed' || state === 'processing')) return 'processing';
  if (event === 'queue' && (state === 'none' || state === 'failed' || state === 'manual_action')) return 'pending';
  return state;
}

export function classifyStripeRefund(value: { id?: string; status?: string }): { id: string; state: 'processing' | 'refunded' } {
  if (!value.id) throw new Error('stripe_refund_invalid_response');
  if (value.status === 'pending') return { id: value.id, state: 'processing' };
  if (value.status === 'succeeded') return { id: value.id, state: 'refunded' };
  if (value.status === 'failed' || value.status === 'canceled') throw new Error(`stripe_refund_${value.status}`);
  throw new Error('stripe_refund_invalid_response');
}
