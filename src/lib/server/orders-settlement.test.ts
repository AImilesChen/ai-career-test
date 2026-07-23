import { describe, expect, it } from 'vitest';
import { settleOrderState } from './orders';

describe('Stripe order monotonic settlement', () => {
  it('does not let late checkout events reactivate a refunded or disputed order', () => {
    expect(settleOrderState('refunded', 'revoked', 'checkout_complete')).toEqual({ status: 'refunded', entitlement: 'revoked' });
    expect(settleOrderState('refunded', 'revoked', 'checkout_complete')).toEqual({ status: 'refunded', entitlement: 'revoked' });
  });
  it('handles disputes and refunds as terminal revocations', () => {
    expect(settleOrderState('fulfilled', 'active', 'dispute_opened')).toEqual({ status: 'refunded', entitlement: 'revoked' });
    expect(settleOrderState('paid', 'active', 'refunded')).toEqual({ status: 'refunded', entitlement: 'revoked' });
  });
});
