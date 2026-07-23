import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { integrationReadiness } from '@/lib/server/integrations';

describe('integration health', () => {
  it('keeps preflight aligned with readiness integration names and the OpenRouter contract', () => {
    const preflight = readFileSync(join(process.cwd(), 'scripts/preflight.mjs'), 'utf8');
    expect(preflight).toContain("resend_delivery: 'email_delivery'");
    expect(preflight).not.toContain('OPENAI_API_KEY');
  });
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

  it('fails closed when only the legacy OPENAI key is configured', () => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x',
      OPENAI_API_KEY: 'legacy-mismatch', REPORTS_BUCKET: {}, DB: {},
      RESEND_API_KEY: 'x', RESEND_FROM: 'x',
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.missing).toContain('OPENROUTER_API_KEY');
    expect(readiness.integrations.ai_generation).toBe(false);
    expect(JSON.stringify(readiness)).not.toContain('legacy-mismatch');
  });

  it.each([
    [{ OPENROUTER_BASE_URL: 'https://api.openai.com/v1', OPENROUTER_MODEL: 'openai/gpt-4o-mini' }, 'direct OpenAI base'],
    [{ OPENROUTER_BASE_URL: 'https://openrouter.ai/api/v1', OPENROUTER_MODEL: 'deepseek/deepseek-chat' }, 'non-OpenAI downstream model'],
  ])('fails readiness closed for %s', (providerOverride) => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x',
      OPENROUTER_API_KEY: 'x', REPORTS_BUCKET: {}, DB: {},
      RESEND_API_KEY: 'x', RESEND_FROM: 'x', ...providerOverride,
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.integrations.ai_generation).toBe(false);
  });

  it.each([
    { OPENROUTER_API_KEY: '   ' },
    { OPENROUTER_API_KEY: 42 },
  ])('fails readiness closed for malformed credentials', (providerOverride) => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x',
      REPORTS_BUCKET: {}, DB: {}, RESEND_API_KEY: 'x', RESEND_FROM: 'x',
      ...providerOverride,
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.integrations.ai_generation).toBe(false);
    expect(readiness.missing).toContain('OPENROUTER_API_KEY');
  });

  it.each([
    [{ OPENROUTER_BASE_URL: 42 }, 'OPENROUTER_BASE_URL'],
    [{ OPENROUTER_MODEL: 42 }, 'OPENROUTER_MODEL'],
  ] as const)('fails readiness closed for non-string optional provider fields', (providerOverride, invalidField) => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x',
      OPENROUTER_API_KEY: 'x', REPORTS_BUCKET: {}, DB: {},
      RESEND_API_KEY: 'x', RESEND_FROM: 'x', ...providerOverride,
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.integrations.ai_generation).toBe(false);
    expect(readiness.missing).toContain(invalidField);
  });

  it('reports only the invalid provider field', () => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x',
      OPENROUTER_API_KEY: 'x', OPENROUTER_BASE_URL: 'https://api.openai.com/v1',
      OPENROUTER_MODEL: 'openai/gpt-4o-mini', REPORTS_BUCKET: {}, DB: {},
      RESEND_API_KEY: 'x', RESEND_FROM: 'x',
    });
    expect(readiness.missing).toEqual(['OPENROUTER_BASE_URL']);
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
