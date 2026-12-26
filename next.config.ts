import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_PRO_PREVIEW: ((process.env.CAREER_PRO_SANDBOX === '1' && process.env.STRIPE_MODE === 'test') ||
      (process.env.CAREER_PRO_LIVE === '1' && process.env.STRIPE_MODE === 'live')) ? '1' : '0',
    NEXT_PUBLIC_PRO_TEST: process.env.CAREER_PRO_SANDBOX === '1' && process.env.STRIPE_MODE === 'test' ? '1' : '0',
  },
  async headers() {
    const contentSecurityPolicy = [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self' https://accounts.google.com https://checkout.stripe.com",
      "script-src 'self' 'unsafe-inline' https://plausible.io https://www.googletagmanager.com https://www.clarity.ms",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://lh3.googleusercontent.com https://*.clarity.ms",
      "font-src 'self' data:",
      "connect-src 'self' https://plausible.io https://www.google-analytics.com https://*.google-analytics.com https://www.clarity.ms https://*.clarity.ms",
      "frame-src 'self' blob: https://checkout.stripe.com",
      "upgrade-insecure-requests",
    ].join('; ');
    return [{
      // The signed PDF response supplies its own narrowly-scoped SAMEORIGIN policy.
      // Excluding both public and rewritten API paths prevents the global DENY headers
      // from overriding that response and breaking the paid in-site viewer.
      source: '/:path((?!v1/assessments/[^/]+/report/?$|api/v1/assessments/[^/]+/report/?$).*)',
      headers: [
        { key: 'Content-Security-Policy', value: contentSecurityPolicy },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.stripe.com")' },
        { key: 'X-Frame-Options', value: 'DENY' },
      ],
    }, {
      source: '/growth/share/:path*',
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
    }, {
      source: '/workspace/:path*',
      headers: [
        { key: 'Cache-Control', value: 'private, no-store' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    }];
  },
  async redirects() {
    return [
      { source: '/privacy-policy', destination: '/privacy', permanent: true },
      { source: '/tos', destination: '/terms', permanent: true },
      { source: '/cookies', destination: '/cookie-policy', permanent: true },
      { source: '/refund', destination: '/refund-policy', permanent: true },
      { source: '/ai', destination: '/ai-policy', permanent: true },
      { source: '/personality-career-test', destination: '/career-personality-test', permanent: true },
    ];
  },
  async rewrites() {
    // External API contract is /v1/*; internal Next.js routes live in src/app/api/v1/*.
    return [
      { source: '/v1/auth/google/callback', destination: '/api/v1/auth/google/callback' },
      { source: '/v1/auth/google/start', destination: '/api/v1/auth/google/start' },
      { source: '/v1/auth/session', destination: '/api/v1/auth/session' },
      { source: '/v1/membership', destination: '/api/v1/membership' },
      { source: '/v1/workspace', destination: '/api/v1/workspace' },
      { source: '/v1/workspace/resume', destination: '/api/v1/workspace/resume' },
      { source: '/v1/workspace/access', destination: '/api/v1/workspace/access' },
      { source: '/v1/assessment-drafts', destination: '/api/v1/assessment-drafts' },
      { source: '/v1/assessment-drafts/:id', destination: '/api/v1/assessment-drafts/:id' },
      { source: '/v1/assessments', destination: '/api/v1/assessments' },
      { source: '/v1/assessments/:id', destination: '/api/v1/assessments/:id' },
      { source: '/v1/assessments/:id/report', destination: '/api/v1/assessments/:id/report' },
      { source: '/v1/assessments/:id/report/resend', destination: '/api/v1/assessments/:id/report/resend' },
      { source: '/v1/assessments/:id/report-jobs', destination: '/api/v1/assessments/:id/report-jobs' },
      { source: '/v1/checkout/sessions', destination: '/api/v1/checkout/sessions' },
      { source: '/v1/coach', destination: '/api/v1/coach' },
      { source: '/v1/job-feed', destination: '/api/v1/job-feed' },
      { source: '/v1/job-feed/actions', destination: '/api/v1/job-feed/actions' },
      { source: '/v1/job-feed/saved', destination: '/api/v1/job-feed/saved' },
      { source: '/v1/job-feed/saved/:id', destination: '/api/v1/job-feed/saved/:id' },
      { source: '/v1/assessments/:id/addon-eligibility', destination: '/api/v1/assessments/:id/addon-eligibility' },
      { source: '/v1/orders/by-checkout-session/:id', destination: '/api/v1/orders/by-checkout-session/:id' },
      { source: '/v1/report-jobs/:id', destination: '/api/v1/report-jobs/:id' },
      { source: '/v1/growth/:path*', destination: '/api/v1/growth/:path*' },
      { source: '/v1/interview-practices', destination: '/api/v1/interview-practices' },
      { source: '/v1/interview-practices/:id', destination: '/api/v1/interview-practices/:id' },
      { source: '/v1/interview-practices/:id/versions', destination: '/api/v1/interview-practices/:id/versions' },
      { source: '/v1/resume-projects', destination: '/api/v1/resume-projects' },
      { source: '/v1/resume-projects/:path*', destination: '/api/v1/resume-projects/:path*' },
      { source: '/v1/resume-suggestions/:path*', destination: '/api/v1/resume-suggestions/:path*' },
      { source: '/v1/resume-evidence/:path*', destination: '/api/v1/resume-evidence/:path*' },
      { source: '/v1/resume-versions/:path*', destination: '/api/v1/resume-versions/:path*' },
      { source: '/v1/resume-exports/:path*', destination: '/api/v1/resume-exports/:path*' },
      { source: '/v1/cover-letter-projects', destination: '/api/v1/cover-letter-projects' },
      { source: '/v1/cover-letter-projects/:path*', destination: '/api/v1/cover-letter-projects/:path*' },
      { source: '/v1/cover-letter-suggestions/:path*', destination: '/api/v1/cover-letter-suggestions/:path*' },
      { source: '/v1/cover-letter-versions/:path*', destination: '/api/v1/cover-letter-versions/:path*' },
      { source: '/v1/cover-letter-exports/:path*', destination: '/api/v1/cover-letter-exports/:path*' },
      { source: '/v1/mock-interviews', destination: '/api/v1/mock-interviews' },
      { source: '/v1/mock-interviews/:path*', destination: '/api/v1/mock-interviews/:path*' },
      { source: '/v1/negotiation-cases', destination: '/api/v1/negotiation-cases' },
      { source: '/v1/negotiation-cases/:path*', destination: '/api/v1/negotiation-cases/:path*' },
      { source: '/v1/journey-task-links', destination: '/api/v1/journey-task-links' },
      { source: '/v1/journey-task-links/:id', destination: '/api/v1/journey-task-links/:id' },
      { source: '/v1/public/careers', destination: '/api/v1/public/careers' },
      { source: '/v1/public/careers/:id', destination: '/api/v1/public/careers/:id' },
      { source: '/v1/public/interview-prep', destination: '/api/v1/public/interview-prep' },
      { source: '/v1/public/interview-prep/:id', destination: '/api/v1/public/interview-prep/:id' },
      { source: '/v1/blog/:path*', destination: '/api/v1/blog/:path*' },
      { source: '/v1/admin/blog/:path*', destination: '/api/v1/admin/blog/:path*' },
      { source: '/v1/report-jobs/:id/retry', destination: '/api/v1/report-jobs/:id/retry' },
      { source: '/v1/webhooks/stripe', destination: '/api/v1/webhooks/stripe' },
      { source: '/v1/health/integrations', destination: '/api/v1/health/integrations' },
    ];
  },
};
export default nextConfig;
