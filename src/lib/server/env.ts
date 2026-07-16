// Cloudflare environment variables typed for backend
export interface CloudflareEnv {
  // Bindings
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  DB: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  REPORTS_BUCKET: any;

  // Secrets (backend only)
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  GOOGLE_REDIRECT_URI?: string;
  SESSION_SECRET: string;
  STRIPE_TEST_SECRET_KEY?: string;
  STRIPE_TEST_WEBHOOK_SECRET?: string;
  STRIPE_TEST_PRICE_REPORT?: string;
  STRIPE_TEST_PRICE_RESUME?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;

  // Worker meta
  APP_ENV?: 'development' | 'production';
  BASE_URL?: string;
  FRONTEND_ORIGIN?: string;
}

export function env(): CloudflareEnv {
  // @ts-expect-error process is injected by Cloudflare nodejs compat and wrangler bindings
  return process.env as CloudflareEnv;
}
