import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('commercial launch hardening', () => {
  it('allows the configured consent-gated analytics providers through CSP', () => {
    const config = read('next.config.ts');
    for (const origin of [
      'https://plausible.shipsolo.io',
      'https://www.googletagmanager.com',
      'https://www.google-analytics.com',
      'https://www.clarity.ms',
    ]) {
      expect(config).toContain(origin);
    }
    expect(config).not.toContain('https://static.cloudflareinsights.com');
  });

  it('keeps all analytics scripts behind consent and publishes the Ahrefs verification tag', () => {
    const analytics = read('src/components/ConsentAnalytics.tsx');
    const layout = read('src/app/layout.tsx');
    expect(analytics).toContain('if (!enabled) return null');
    expect(analytics).toContain('https://plausible.shipsolo.io/js/pa-j64i84t5y-tq9pE5X2UQY.js');
    expect(analytics).toContain('xocucw8f02');
    expect(analytics).toContain('G-GL6MZVE0TV');
    expect(layout).toContain('77Jfx2qZwlY1VTOkIOzv2Q');
    expect(layout).toContain("'ahrefs-site-verification'");
  });

  it('uses the deployed API route as the default Google OAuth callback', () => {
    const oauth = read('src/lib/server/oauth.ts');
    expect(oauth).toContain('`${e.BASE_URL}/api/v1/auth/google/callback`');
    expect(oauth).not.toContain('`${e.BASE_URL}/v1/auth/google/callback`');
  });

  it('uses a dedicated brand mark in the site header', () => {
    const header = read('src/components/Header.tsx');
    const logo = read('public/logo-mark.svg');
    expect(header).toContain('src="/logo-mark.svg"');
    expect(header).toContain('AI Career Test');
    expect(logo).toContain('viewBox="0 0 64 64"');
    expect(logo).toContain('#50f1cf');
  });

  it('renders dynamic metadata in the initial HTML and keeps large social previews', () => {
    const config = read('next.config.ts');
    const slugPage = read('src/app/[slug]/page.tsx');
    expect(config).toContain('htmlLimitedBots: /.*/');
    expect(slugPage).toContain('images: [socialImage]');
    expect(slugPage).toContain("card: 'summary_large_image'");
  });

  it('prevents identity responses from being cached', () => {
    const route = read('src/app/api/v1/auth/session/route.ts');
    expect(route).toContain("'Cache-Control': 'no-store, private'");
  });

  it('keeps the public health response minimal without reporting false success', () => {
    const route = read('src/app/api/v1/health/integrations/route.ts');
    expect(route).toContain('jsonResponse({ ok: ready }');
    expect(route).toContain('status: ready ? 200 : 503');
    expect(route).not.toContain('missing:');
    expect(route).not.toContain('integrations:');
  });

  it('does not cascade-delete durable orders, assessments, or reports with a session', () => {
    const retention = read('src/lib/server/retention.ts');
    const session = read('src/lib/server/session.ts');
    expect(retention).toContain('NOT EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)');
    expect(session).toContain('UPDATE sessions SET user_id = NULL');
    expect(session).toContain('NOT EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)');
    const orderMigration = read('migrations/0005_durable_order_session_fk.sql');
    expect(orderMigration).toContain('ON DELETE SET NULL');
    expect(orderMigration).not.toMatch(/^\s*session_id TEXT NOT NULL/m);
    expect(orderMigration).toContain('report_job_order_map');
    expect(orderMigration).toContain('webhook_order_map');
    const assessmentMigration = read('migrations/0006_durable_assessment_session_fk.sql');
    expect(assessmentMigration).toContain('session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL');
    expect(assessmentMigration).toContain('order_assessment_map');
    expect(assessmentMigration).toContain('report_jobs_backup');
  });

  it('records the verified purchase milestone without trusting a return URL', () => {
    const checkout = read('src/components/CheckoutPreview.tsx');
    expect(checkout).toContain("trackCareerEvent('purchase_confirmed'");
    expect(checkout).toContain("['paid', 'fulfilled'].includes(order.status)");
    expect(checkout).toContain('aict-purchase-confirmed:');
  });

  it('provides a support page and exposes it in navigation and sitemap', () => {
    expect(read('src/app/support/page.tsx')).toContain('Contact support');
    const footer = read('src/components/Footer.tsx');
    expect(footer).toContain("['Support', '/support']");
    expect(read('src/app/sitemap.ts')).toContain("'/support'");
  });

  it('documents the real data and delivery providers', () => {
    const legal = read('src/lib/legal-content.ts');
    for (const provider of ['Google', 'Cloudflare', 'Stripe', 'Resend', 'Plausible']) {
      expect(legal).toContain(provider);
    }
    expect(legal).toContain('30 days');
    expect(legal).toContain('seven days');
    expect(legal).toContain('access, correct, export, or delete');
  });

  it('gives SEO landing pages intent-specific explanatory content', () => {
    const content = read('src/lib/content.ts');
    expect(content).toContain('whoFor');
    expect(content).toContain('whatYouLearn');
    expect(content).toContain('howToUse');
  });
});
