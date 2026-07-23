import { validateReportProviderConfig } from './report-provider';

const required = [
  'DB',
  'REPORTS_BUCKET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'SESSION_SECRET',
  'STRIPE_TEST_SECRET_KEY',
  'STRIPE_TEST_WEBHOOK_SECRET',
  'STRIPE_TEST_PRICE_REPORT',
  'STRIPE_TEST_PRICE_RESUME',
  'OPENROUTER_API_KEY',
  'RESEND_API_KEY',
  'RESEND_FROM',
] as const;

export function integrationReadiness(environment: Record<string, unknown>) {
  const providerValidation = validateReportProviderConfig({
    OPENROUTER_API_KEY: environment.OPENROUTER_API_KEY,
    OPENROUTER_BASE_URL: environment.OPENROUTER_BASE_URL,
    OPENROUTER_MODEL: environment.OPENROUTER_MODEL,
  });
  const aiGeneration = providerValidation.ok;
  const missing = new Set<string>(required.filter((name) => !environment[name]));
  if (!providerValidation.ok) missing.add(providerValidation.field);
  const missingNames = [...missing];
  return {
    status: missingNames.length || !aiGeneration ? 'external_gate' as const : 'ready' as const,
    missing: missingNames,
    integrations: {
      assessment_persistence: Boolean(environment.DB),
      order_entitlement_refund: Boolean(environment.DB),
      r2_signed_reports: Boolean(environment.REPORTS_BUCKET),
      google_oauth: Boolean(environment.GOOGLE_CLIENT_ID && environment.GOOGLE_CLIENT_SECRET && environment.SESSION_SECRET),
      stripe_test_checkout: Boolean(environment.STRIPE_TEST_SECRET_KEY && environment.STRIPE_TEST_PRICE_REPORT && environment.STRIPE_TEST_PRICE_RESUME),
      stripe_webhook: Boolean(environment.STRIPE_TEST_WEBHOOK_SECRET),
      ai_generation: aiGeneration,
      in_site_pdf_download: Boolean(environment.DB && environment.REPORTS_BUCKET && environment.SESSION_SECRET),
      email_delivery: Boolean(environment.RESEND_API_KEY && environment.RESEND_FROM),
    },
  };
}
