import fs from 'node:fs';
import path from 'node:path';

// This command classifies launch evidence. It never reads or prints secret values.
const root = process.cwd();
const backendChecks = {
  google_oauth: 'google_oauth',
  assessment_persistence: 'assessment_persistence',
  stripe_test_checkout: 'stripe_test_checkout',
  stripe_webhook: 'stripe_webhook',
  order_entitlement_refund: 'order_entitlement_refund',
  ai_generation: 'ai_generation',
  r2_signed_reports: 'r2_signed_reports',
  resume_private_storage: 'resume_private_storage',
  in_site_pdf_download: 'in_site_pdf_download',
  resend_delivery: 'email_delivery',
};
const allowedMissingNames = new Set([
  'DB', 'REPORTS_BUCKET', 'RESUME_BUCKET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
  'SESSION_SECRET', 'STRIPE_TEST_SECRET_KEY', 'STRIPE_TEST_WEBHOOK_SECRET',
  'STRIPE_TEST_PRICE_REPORT', 'STRIPE_TEST_PRICE_RESUME', 'OPENROUTER_API_KEY',
  'OPENROUTER_BASE_URL', 'OPENROUTER_MODEL', 'RESEND_API_KEY', 'RESEND_FROM',
]);
const configuredApiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, '');
const codePresent = (file, marker) => {
  try { return fs.readFileSync(path.join(root, file), 'utf8').includes(marker); } catch { return false; }
};
const optionalPublic = (value, fallback) => ({
  status: value ? 'configured' : fallback,
  requiredForLaunch: false,
  evidence: value ? 'local_env_name_present' : 'code_default_or_optional',
});
const declared = (file, marker) => codePresent(file, marker) ? 'declared_unverified' : 'missing_declaration';

const report = {
  CODE: {
    api_same_origin_default: optionalPublic(configuredApiBase, 'same_origin_default'),
    ga4: optionalPublic(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID, 'optional_unconfigured'),
    clarity: optionalPublic(process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID, 'optional_unconfigured'),
    gsc_verification: optionalPublic(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION, 'optional_unconfigured'),
    bing_verification: optionalPublic(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION, 'optional_unconfigured'),
    integration_health_route: {
      status: codePresent('src/app/api/v1/health/integrations/route.ts', 'integrationReadiness') ? 'implemented' : 'missing_code',
      requiredForLaunch: true,
    },
  },
  BOUND_RUNTIME: {
    cloudflare_d1: { status: declared('wrangler.jsonc', '"binding": "DB"') },
    reports_r2: { status: declared('wrangler.jsonc', '"binding": "REPORTS_BUCKET"') },
    resume_private_r2: { status: declared('wrangler.jsonc', '"binding": "RESUME_BUCKET"') },
    worker_secrets: { status: 'unverified_not_read_from_local_shell', evidence: 'secret values are intentionally not inspected' },
  },
  RUNTIME_CONFIGURATION: {
    integration_health: { status: configuredApiBase ? 'pending_probe' : 'pending_same_origin_probe' },
  },
  LAUNCH: {
    status: 'external_gate',
    requiredExternalEvidence: [
      'deployed Worker binding verification plus D1 read/write transaction',
      'private REPORTS_BUCKET and RESUME_BUCKET put/get/delete exercises',
      'Google OAuth authorization/callback/session exercise',
      'Stripe Test checkout/webhook/refund-entitlement exercise where payment is enabled',
      'OpenRouter report generation and private PDF download exercise',
      'Resend delivery exercise',
      'deployed same-origin route smoke',
      'production privacy-data-flow review',
    ],
  },
};

if (configuredApiBase) {
  try {
    const response = await fetch(`${configuredApiBase}/v1/health/integrations`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      report.RUNTIME_CONFIGURATION.integration_health = { status: 'endpoint_http_error', httpStatus: response.status };
    } else {
      const payload = await response.json();
      const integrationPayload = payload && typeof payload === 'object' && payload.integrations && typeof payload.integrations === 'object'
        ? payload.integrations
        : null;
      const validMissing = Array.isArray(payload?.missing)
        && payload.missing.every((value) => typeof value === 'string' && allowedMissingNames.has(value));
      const validIntegrations = integrationPayload
        && Object.values(backendChecks).every((name) => typeof integrationPayload[name] === 'boolean');
      const validPayload = payload && typeof payload === 'object'
        && (payload.status === 'configuration_ready' || payload.status === 'external_gate')
        && payload.evidence === 'configuration_presence_only'
        && validMissing
        && validIntegrations;
      if (!validPayload) {
        report.RUNTIME_CONFIGURATION.integration_health = { status: 'invalid_readiness_payload', httpStatus: response.status };
      } else {
        const integrations = Object.fromEntries(
          Object.entries(backendChecks).map(([name, readinessName]) => [name, integrationPayload[readinessName] === true]),
        );
        const missing = payload.missing;
        const configured = payload.status === 'configuration_ready' && missing.length === 0 && Object.values(integrations).every(Boolean);
        report.RUNTIME_CONFIGURATION.integration_health = {
          status: configured ? 'configuration_ready' : 'external_gate',
          httpStatus: response.status,
          integrations,
          missingNames: missing,
        };
        if (configured) {
          report.BOUND_RUNTIME.cloudflare_d1.status = 'binding_present_unexercised';
          report.BOUND_RUNTIME.reports_r2.status = 'binding_present_unexercised';
          report.BOUND_RUNTIME.resume_private_r2.status = 'binding_present_unexercised';
          report.BOUND_RUNTIME.worker_secrets.status = 'configuration_present_not_e2e_verified';
        }
      }
    }
  } catch {
    report.RUNTIME_CONFIGURATION.integration_health = { status: 'endpoint_unreachable' };
  }
}

const codeReady = report.CODE.integration_health_route.status === 'implemented';
const declarationsReady = [
  report.BOUND_RUNTIME.cloudflare_d1,
  report.BOUND_RUNTIME.reports_r2,
  report.BOUND_RUNTIME.resume_private_r2,
].every((item) => item.status !== 'missing_declaration');
const runtimeConfigured = report.RUNTIME_CONFIGURATION.integration_health.status === 'configuration_ready';
if (codeReady && declarationsReady && runtimeConfigured) report.LAUNCH.status = 'external_e2e_required';

console.log(JSON.stringify(report, null, 2));
// Configuration presence is necessary but never sufficient launch evidence.
process.exitCode = 1;
