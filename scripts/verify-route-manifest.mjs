#!/usr/bin/env node
// Verifies that every internal /api/v1/* route is exposed as an external /v1/* rewrite.
// Run after `next build` (or standalone) to fail the build if the API contract diverges.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const EXPECTED_EXTERNAL = new Set([
  '/v1/auth/google/callback',
  '/v1/auth/google/start',
  '/v1/auth/session',
  '/v1/workspace',
  '/v1/workspace/access',
  '/v1/workspace/resume',
  '/v1/assessment-drafts',
  '/v1/assessment-drafts/:id',
  '/v1/assessments',
  '/v1/assessments/:id',
  '/v1/assessments/:id/report',
  '/v1/assessments/:id/report/resend',
  '/v1/assessments/:id/report-jobs',
  '/v1/checkout/sessions',
  '/v1/coach',
  '/v1/job-feed',
  '/v1/job-feed/actions',
  '/v1/job-feed/saved',
  '/v1/job-feed/saved/:id',
  '/v1/assessments/:id/addon-eligibility',
  '/v1/orders/by-checkout-session/:id',
  '/v1/report-jobs/:id',
  '/v1/report-jobs/:id/retry',
  '/v1/webhooks/stripe',
  '/v1/health/integrations',
  '/v1/public/careers',
  '/v1/public/careers/:id',
  '/v1/public/interview-prep',
  '/v1/public/interview-prep/:id',
  '/v1/interview-practices',
  '/v1/interview-practices/:id',
  '/v1/interview-practices/:id/versions',
  '/v1/journey-task-links',
  '/v1/journey-task-links/:id',
]);

async function collectRouteFiles(dir, prefix = '') {
  const entries = [];
  const items = await readdir(dir, { withFileTypes: true });
  for (const item of items) {
    const path = join(dir, item.name);
    if (item.isDirectory()) {
      entries.push(...(await collectRouteFiles(path, `${prefix}/${item.name}`)));
    } else if (item.name === 'route.ts') {
      entries.push(prefix || '/');
    }
  }
  return entries;
}

async function main() {
  const routesRoot = join(process.cwd(), 'src', 'app', 'api', 'v1');
  const internal = await collectRouteFiles(routesRoot, '/api/v1');
  const normalized = internal.map((r) => {
    const stripped = r.replace(/^\//, '').replace(/\/\(.*?\)/g, '').split('/').filter(Boolean);
    // Replace dynamic segments with :id placeholders and drop the /api/v1 prefix
    const external = stripped.map((s) => (s.startsWith('[') && s.endsWith(']') ? ':id' : s));
    return '/v1/' + external.slice(2).join('/');
  });

  const missing = [];
  for (const expected of EXPECTED_EXTERNAL) {
    if (!normalized.includes(expected)) {
      missing.push(expected);
    }
  }
  if (missing.length) {
    console.error('Route contract mismatch: missing external routes:', missing);
    process.exit(1);
  }

  // Also confirm next.config.ts rewrites each expected route
  const nextConfig = await readFile(join(process.cwd(), 'next.config.ts'), 'utf8');
  for (const expected of EXPECTED_EXTERNAL) {
    if (!nextConfig.includes(`source: '${expected}'`)) {
      console.error('Route contract mismatch: next.config.ts missing rewrite for', expected);
      process.exit(1);
    }
  }

  console.log(`Route contract OK: ${EXPECTED_EXTERNAL.size} external routes verified.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
