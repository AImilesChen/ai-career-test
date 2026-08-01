import { validateReportProviderConfig } from './report-provider';

const required = [
  'DB',
  'REPORTS_BUCKET',
  'RESUME_BUCKET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'SESSION_SECRET',
  'STRIPE_TEST_SECRET_KEY',
  'STRIPE_TEST_WEBHOOK_SECRET',
  'STRIPE_TEST_PRICE_REPORT',
  'STRIPE_TEST_PRICE_RESUME',
  'STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON',
  'OPENROUTER_API_KEY',
  'RESEND_API_KEY',
  'RESEND_FROM',
] as const;

type RequiredName = typeof required[number];
const bindingNames = new Set<RequiredName>(['DB', 'REPORTS_BUCKET', 'RESUME_BUCKET']);
const configured = (name: RequiredName, value: unknown): boolean =>
  bindingNames.has(name)
    ? typeof value === 'object' && value !== null
    : typeof value === 'string' && value.trim().length > 0;

export function integrationReadiness(environment: Record<string, unknown>) {
  const providerValidation = validateReportProviderConfig({
    OPENROUTER_API_KEY: environment.OPENROUTER_API_KEY,
    OPENROUTER_BASE_URL: environment.OPENROUTER_BASE_URL,
    OPENROUTER_MODEL: environment.OPENROUTER_MODEL,
  });
  const aiGeneration = providerValidation.ok;
  const missing = new Set<string>(required.filter((name) => !configured(name, environment[name])));
  if (!providerValidation.ok) missing.add(providerValidation.field);
  const missingNames = [...missing];
  const allConfigured = (...names: RequiredName[]) => names.every((name) => configured(name, environment[name]));
  return {
    // This endpoint proves configuration presence and shape only. It is not an
    // external-service E2E probe and must never be promoted to launch approval.
    status: missingNames.length || !aiGeneration ? 'external_gate' as const : 'configuration_ready' as const,
    evidence: 'configuration_presence_only' as const,
    missing: missingNames,
    integrations: {
      assessment_persistence: allConfigured('DB'),
      order_entitlement_refund: allConfigured('DB'),
      r2_signed_reports: allConfigured('REPORTS_BUCKET'),
      resume_private_storage: allConfigured('RESUME_BUCKET'),
      google_oauth: allConfigured('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SESSION_SECRET'),
      stripe_test_checkout: allConfigured('STRIPE_TEST_SECRET_KEY', 'STRIPE_TEST_PRICE_REPORT', 'STRIPE_TEST_PRICE_RESUME', 'STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON'),
      stripe_webhook: allConfigured('STRIPE_TEST_WEBHOOK_SECRET'),
      ai_generation: aiGeneration,
      in_site_pdf_download: allConfigured('DB', 'REPORTS_BUCKET', 'SESSION_SECRET'),
      email_delivery: allConfigured('RESEND_API_KEY', 'RESEND_FROM'),
    },
  };
}
