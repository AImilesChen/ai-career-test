import { describe, expect, it } from 'vitest';
import { parseStripeMode } from './stripe-config';

describe('Stripe runtime mode', () => {
  it.each(['test', 'live'] as const)('accepts explicit %s mode', (mode) => {
    expect(parseStripeMode(mode)).toBe(mode);
  });

  it.each([undefined, null, '', 'production', 'TEST'])('fails closed for missing or invalid mode: %s', (mode) => {
    expect(() => parseStripeMode(mode)).toThrow('stripe_mode_not_configured');
  });
});
