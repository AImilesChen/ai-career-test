import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('commercial launch hardening', () => {
  it('allows only consent-gated analytics providers through CSP', () => {
    const config = read('next.config.ts');
    expect(config).toContain('https://plausible.io');
    expect(config).toContain('https://www.googletagmanager.com');
    expect(config).toContain('https://www.google-analytics.com');
    expect(config).toContain('https://www.clarity.ms');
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

  it('does not cascade-delete durable orders when a session expires or signs out', () => {
    const retention = read('src/lib/server/retention.ts');
    const session = read('src/lib/server/session.ts');
    expect(retention).toContain('NOT EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)');
    expect(session).toContain('UPDATE sessions SET user_id = NULL');
    expect(session).toContain('NOT EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)');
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
