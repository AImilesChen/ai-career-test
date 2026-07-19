import { describe, expect, it } from 'vitest';
import { integrationReadiness } from '@/lib/server/integrations';

describe('integration health', () => {
  it('reports external_gate without exposing secret values', () => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'configured-client',
      GOOGLE_CLIENT_SECRET: 'configured-secret',
      REPORTS_BUCKET: {},
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.missing).toEqual(expect.arrayContaining([
      'SESSION_SECRET',
      'STRIPE_TEST_SECRET_KEY',
      'OPENROUTER_API_KEY',
    ]));
    expect(JSON.stringify(readiness)).not.toContain('configured-secret');
  });

  it('requires email delivery configuration before becoming ready', () => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x',
      OPENROUTER_API_KEY: 'x', REPORTS_BUCKET: {}, DB: {},
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.missing).toEqual(['RESEND_API_KEY', 'RESEND_FROM']);
    expect(readiness.integrations.in_site_pdf_download).toBe(true);
    expect(readiness.integrations.email_delivery).toBe(false);

    const configured = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x',
      OPENROUTER_API_KEY: 'x', REPORTS_BUCKET: {}, DB: {}, RESEND_API_KEY: 'x', RESEND_FROM: 'x',
    });
    expect(configured.status).toBe('ready');
  });
});
