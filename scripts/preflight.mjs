const publicChecks = {
  api_base: process.env.NEXT_PUBLIC_API_BASE_URL,
  ga4_measurement_id: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
  clarity_project_id: process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID,
  gsc_verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
  bing_verification: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION,
};

const report = {
  frontend: Object.fromEntries(
    Object.entries(publicChecks).map(([name, value]) => [name, value ? 'present' : 'missing']),
  ),
  backend: {
    google_oauth: 'unverified',
    assessment_persistence: 'unverified',
    stripe_test_checkout: 'unverified',
    stripe_webhook: 'unverified',
    order_entitlement_refund: 'unverified',
    ai_generation: 'unverified',
    r2_signed_reports: 'unverified',
    resend_delivery: 'unverified',
  },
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
      for (const key of Object.keys(report.backend)) {
        const value = body?.integrations?.[key];
        report.backend[key] = value === true || value === 'ready' ? 'present' : value === false || value === 'missing' ? 'missing' : 'unverified';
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
