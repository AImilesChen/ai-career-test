const publicChecks = {
  api_base: process.env.NEXT_PUBLIC_API_BASE_URL,
  ga4_measurement_id: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
  clarity_project_id: process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID,
  gsc_verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
  bing_verification: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION,
};

const backendChecks = {
  google_oauth: 'google_oauth',
  assessment_persistence: 'assessment_persistence',
  stripe_test_checkout: 'stripe_test_checkout',
  stripe_webhook: 'stripe_webhook',
  order_entitlement_refund: 'order_entitlement_refund',
  ai_generation: 'ai_generation',
  r2_signed_reports: 'r2_signed_reports',
  resend_delivery: 'email_delivery',
};

const report = {
  frontend: Object.fromEntries(
    Object.entries(publicChecks).map(([name, value]) => [name, value ? 'present' : 'missing']),
  ),
  backend: Object.fromEntries(Object.keys(backendChecks).map((name) => [name, 'unverified'])),
};

const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, '');
if (base) {
  try {
    const response = await fetch(`${base}/v1/health/integrations`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const body = await response.json();
      for (const [reportKey, readinessKey] of Object.entries(backendChecks)) {
        const value = body?.integrations?.[readinessKey];
        report.backend[reportKey] = value === true || value === 'ready' ? 'present' : value === false || value === 'missing' ? 'missing' : 'unverified';
      }
    } else {
      for (const key of Object.keys(report.backend)) report.backend[key] = 'endpoint_unavailable';
    }
  } catch {
    for (const key of Object.keys(report.backend)) report.backend[key] = 'endpoint_unreachable';
  }
}

console.log(JSON.stringify(report, null, 2));
if (Object.values(report.frontend).includes('missing') || Object.values(report.backend).some((value) => value !== 'present')) {
  process.exitCode = 2;
}
