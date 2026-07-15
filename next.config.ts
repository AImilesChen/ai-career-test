import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: '/privacy-policy', destination: '/privacy', permanent: true },
      { source: '/tos', destination: '/terms', permanent: true },
      { source: '/cookies', destination: '/cookie-policy', permanent: true },
      { source: '/refund', destination: '/refund-policy', permanent: true },
      { source: '/ai', destination: '/ai-policy', permanent: true },
    ];
  },
  async rewrites() {
    // External API contract is /v1/*; internal Next.js routes live in src/app/api/v1/*.
    return [
      { source: '/v1/auth/google/callback', destination: '/api/v1/auth/google/callback' },
      { source: '/v1/auth/google/start', destination: '/api/v1/auth/google/start' },
      { source: '/v1/auth/session', destination: '/api/v1/auth/session' },
      { source: '/v1/assessment-drafts', destination: '/api/v1/assessment-drafts' },
      { source: '/v1/assessment-drafts/:id', destination: '/api/v1/assessment-drafts/:id' },
      { source: '/v1/assessments', destination: '/api/v1/assessments' },
      { source: '/v1/assessments/:id', destination: '/api/v1/assessments/:id' },
      { source: '/v1/assessments/:id/report', destination: '/api/v1/assessments/:id/report' },
      { source: '/v1/assessments/:id/report/resend', destination: '/api/v1/assessments/:id/report/resend' },
      { source: '/v1/assessments/:id/report-jobs', destination: '/api/v1/assessments/:id/report-jobs' },
      { source: '/v1/checkout/sessions', destination: '/api/v1/checkout/sessions' },
      { source: '/v1/orders/by-checkout-session/:id', destination: '/api/v1/orders/by-checkout-session/:id' },
      { source: '/v1/report-jobs/:id', destination: '/api/v1/report-jobs/:id' },
      { source: '/v1/report-jobs/:id/retry', destination: '/api/v1/report-jobs/:id/retry' },
      { source: '/v1/webhooks/stripe', destination: '/api/v1/webhooks/stripe' },
      { source: '/v1/health/integrations', destination: '/api/v1/health/integrations' },
    ];
  },
};
export default nextConfig;
