import { getCloudflareContext } from '@opennextjs/cloudflare';

// Cloudflare environment variables typed for backend
export interface CloudflareEnv {
  // Bindings
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  DB: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  REPORTS_BUCKET: any;
  // Private resume sources and exports; never configured for public access.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  RESUME_BUCKET?: any;
  // Public Blog media is isolated from reports and private user assets.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  BLOG_BUCKET?: any;
  // OpenNext static asset binding, used for licensed resume font payloads.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ASSETS?: any;

  // Secrets (backend only)
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GOOGLE_REDIRECT_URI?: string;
  SESSION_SECRET: string;
  CAREER_PRO_SANDBOX?: string;
  CAREER_PRO_LIVE?: string;
  STRIPE_LIVE_PRICE_PRO?: string;
  STRIPE_LIVE_PORTAL_CONFIG?: string;
  STRIPE_LIVE_UPGRADE_COUPON?: string;
  STRIPE_TEST_PRICE_PRO?: string;
  STRIPE_TEST_PORTAL_CONFIG?: string;
  STRIPE_TEST_UPGRADE_COUPON?: string;
  STRIPE_MODE?: 'test' | 'live';
  STRIPE_TEST_SECRET_KEY?: string;
  STRIPE_TEST_WEBHOOK_SECRET?: string;
  STRIPE_TEST_PRICE_REPORT?: string;
  STRIPE_TEST_PRICE_RESUME?: string;
  STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON?: string;
  STRIPE_LIVE_SECRET_KEY?: string;
  STRIPE_LIVE_WEBHOOK_SECRET?: string;
  STRIPE_LIVE_PRICE_REPORT?: string;
  STRIPE_LIVE_PRICE_RESUME?: string;
  STRIPE_LIVE_PRICE_REPORT_TO_RESUME_ADDON?: string;
  ADZUNA_APP_ID?: string;
  ADZUNA_APP_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_BASE_URL?: string;
  DEEPSEEK_MODEL?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  // Comma-separated immutable user IDs. Admin access fails closed when empty.
  ADMIN_USER_IDS?: string;
  // Blog authorization is independent from full-site admin and fails closed.
  BLOG_ENABLED?: string;
  BLOG_ADMIN_USER_IDS?: string;

  // Worker meta
  APP_ENV?: 'development' | 'production';
  BASE_URL?: string;
  FRONTEND_ORIGIN?: string;
  // Career Growth is additive and fail-closed until explicitly enabled.
  GROWTH_ENABLED?: string;
  // Career Journey R3 flags are server authorization truth and fail closed.
  CAREER_CATALOG_PUBLIC_ENABLED?: string;
  INTERVIEW_CATALOG_PUBLIC_ENABLED?: string;
  PRIVATE_INTERVIEW_PRACTICE_ENABLED?: string;
  RESUME_BUILDER_V2_ENABLED?: string;
  COVER_LETTER_BUILDER_ENABLED?: string;
  TEXT_MOCK_INTERVIEW_ENABLED?: string;
  NEGOTIATION_PLANNER_ENABLED?: string;
  JOURNEY_TASK_LINKS_ENABLED?: string;
}

export function env(): CloudflareEnv {
  const bindings = runtimeBindings();
  if (bindings.CAREER_PRO_SANDBOX === '1') {
    return { ...bindings, DEEPSEEK_API_KEY: undefined };
  }
  return bindings;
}

function runtimeBindings(): CloudflareEnv {
  try {
    return getCloudflareContext().env as unknown as CloudflareEnv;
  } catch {
    // Unit tests and `next dev` without the Cloudflare adapter use process.env.
    return process.env as unknown as CloudflareEnv;
  }
}
