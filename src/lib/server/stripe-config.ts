import { env } from './env';
import { assertStripeSecretMode, type Plan, type StripeMode } from './stripe-guards';

export type StripeRuntimeConfig = {
  mode: StripeMode;
  secretKey: string;
  webhookSecret: string | undefined;
  prices: Record<Plan, string | undefined>;
};

export function parseStripeMode(value: unknown): StripeMode {
  if (value !== 'test' && value !== 'live') throw new Error('stripe_mode_not_configured');
  return value;
}

export function getStripeRuntimeConfig(): StripeRuntimeConfig {
  const e = env();
  const mode = parseStripeMode(e.STRIPE_MODE);
  const config: StripeRuntimeConfig = mode === 'live'
    ? {
        mode,
        secretKey: e.STRIPE_LIVE_SECRET_KEY || '',
        webhookSecret: e.STRIPE_LIVE_WEBHOOK_SECRET,
        prices: {
          report: e.STRIPE_LIVE_PRICE_REPORT,
          resume: e.STRIPE_LIVE_PRICE_RESUME,
          report_to_resume_addon: e.STRIPE_LIVE_PRICE_REPORT_TO_RESUME_ADDON,
        },
      }
    : {
        mode,
        secretKey: e.STRIPE_TEST_SECRET_KEY || '',
        webhookSecret: e.STRIPE_TEST_WEBHOOK_SECRET,
        prices: {
          report: e.STRIPE_TEST_PRICE_REPORT,
          resume: e.STRIPE_TEST_PRICE_RESUME,
          report_to_resume_addon: e.STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON,
        },
      };
  if (!config.secretKey) throw new Error('stripe_not_configured');
  assertStripeSecretMode(config.secretKey, mode);
  return config;
}

export function requireStripePrice(config: StripeRuntimeConfig, plan: Plan): string {
  const priceId = config.prices[plan];
  if (!priceId) throw new Error('stripe_price_not_configured');
  return priceId;
}
