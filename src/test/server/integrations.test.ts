import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { integrationReadiness } from '@/lib/server/integrations';

async function runPreflight(payload: unknown): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(payload));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('test server did not bind');
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/preflight.mjs'], {
        cwd: process.cwd(),
        env: { ...process.env, NEXT_PUBLIC_API_BASE_URL: `http://127.0.0.1:${address.port}` },
      });
      let stdout = '', stderr = '';
      child.stdout.on('data', (chunk) => { stdout += String(chunk); });
      child.stderr.on('data', (chunk) => { stderr += String(chunk); });
      child.on('error', reject);
      child.on('close', (code) => resolve({ code, stdout, stderr }));
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

describe('integration health', () => {
  it('keeps preflight aligned with readiness integration names and the DeepSeek direct contract', () => {
    const preflight = readFileSync(join(process.cwd(), 'scripts/preflight.mjs'), 'utf8');
    expect(preflight).toContain("resend_delivery: 'email_delivery'");
    expect(preflight).toContain('DEEPSEEK_API_KEY');
    expect(preflight).not.toContain('OPENROUTER_API_KEY');
    expect(preflight).not.toContain('OPENAI_API_KEY');
  });

  it('fails preflight closed when a reachable health endpoint reports an external gate', async () => {
    const result = await runPreflight({
      status: 'external_gate',
      evidence: 'configuration_presence_only',
      missing: ['GOOGLE_CLIENT_SECRET'],
      integrations: {
        google_oauth: false,
        assessment_persistence: true,
        stripe_test_checkout: true,
        stripe_webhook: true,
        order_entitlement_refund: true,
        ai_generation: true,
        r2_signed_reports: true,
        resume_private_storage: true,
        in_site_pdf_download: true,
        email_delivery: true,
      },
      ignoredSecretValue: 'must-not-appear',
    });
    expect(result.code).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.RUNTIME_CONFIGURATION.integration_health.status).toBe('external_gate');
    expect(report.LAUNCH.status).toBe('external_gate');
    expect(result.stdout).not.toContain('must-not-appear');
  });

  it('keeps launch blocked when configuration is complete but external E2E evidence is absent', async () => {
    const integrations = {
      google_oauth: true,
      assessment_persistence: true,
      stripe_test_checkout: true,
      stripe_webhook: true,
      order_entitlement_refund: true,
      ai_generation: true,
      r2_signed_reports: true,
      resume_private_storage: true,
      in_site_pdf_download: true,
      email_delivery: true,
    };
    const result = await runPreflight({ status: 'configuration_ready', evidence: 'configuration_presence_only', missing: [], integrations });
    expect(result.code).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.RUNTIME_CONFIGURATION.integration_health.status).toBe('configuration_ready');
    expect(report.LAUNCH.status).toBe('external_e2e_required');
  });

  it('rejects an otherwise-ready payload when the documented missing list is absent', async () => {
    const integrations = Object.fromEntries([
      'google_oauth', 'assessment_persistence', 'stripe_test_checkout', 'stripe_webhook',
      'order_entitlement_refund', 'ai_generation', 'r2_signed_reports', 'resume_private_storage',
      'in_site_pdf_download', 'email_delivery',
    ].map((name) => [name, true]));
    const result = await runPreflight({ status: 'configuration_ready', evidence: 'configuration_presence_only', integrations });
    expect(result.code).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.RUNTIME_CONFIGURATION.integration_health.status).toBe('invalid_readiness_payload');
  });

  it('does not echo unknown missing-list strings from an untrusted health response', async () => {
    const result = await runPreflight({
      status: 'external_gate',
      evidence: 'configuration_presence_only',
      missing: ['actual-secret-value'],
      integrations: {},
    });
    expect(result.code).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.RUNTIME_CONFIGURATION.integration_health.status).toBe('invalid_readiness_payload');
    expect(result.stdout).not.toContain('actual-secret-value');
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
      'DEEPSEEK_API_KEY',
    ]));
    expect(JSON.stringify(readiness)).not.toContain('configured-secret');
  });

  it('fails closed when only legacy OpenRouter or OpenAI credentials are configured', () => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x', STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON: 'x',
      OPENROUTER_API_KEY: 'legacy-router-mismatch',
      OPENAI_API_KEY: 'legacy-mismatch', REPORTS_BUCKET: {}, RESUME_BUCKET: {}, DB: {},
      RESEND_API_KEY: 'x', RESEND_FROM: 'x',
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.missing).toContain('DEEPSEEK_API_KEY');
    expect(readiness.integrations.ai_generation).toBe(false);
    expect(JSON.stringify(readiness)).not.toContain('legacy-mismatch');
    expect(JSON.stringify(readiness)).not.toContain('legacy-router-mismatch');
  });

  it.each([
    [{ DEEPSEEK_BASE_URL: 'https://api.openai.com/v1', DEEPSEEK_MODEL: 'openai/gpt-4o-mini' }, 'direct OpenAI base'],
    [{ DEEPSEEK_BASE_URL: 'https://openrouter.ai/api/v1', DEEPSEEK_MODEL: 'deepseek/deepseek-chat' }, 'non-OpenAI downstream model'],
  ])('fails readiness closed for %s', (providerOverride) => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x', STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON: 'x',
      DEEPSEEK_API_KEY: 'x', REPORTS_BUCKET: {}, RESUME_BUCKET: {}, DB: {},
      RESEND_API_KEY: 'x', RESEND_FROM: 'x', ...providerOverride,
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.integrations.ai_generation).toBe(false);
  });

  it.each([
    { DEEPSEEK_API_KEY: '   ' },
    { DEEPSEEK_API_KEY: 42 },
  ])('fails readiness closed for malformed credentials', (providerOverride) => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x', STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON: 'x',
      REPORTS_BUCKET: {}, RESUME_BUCKET: {}, DB: {}, RESEND_API_KEY: 'x', RESEND_FROM: 'x',
      ...providerOverride,
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.integrations.ai_generation).toBe(false);
    expect(readiness.missing).toContain('DEEPSEEK_API_KEY');
  });

  it.each([
    [{ DEEPSEEK_BASE_URL: 42 }, 'DEEPSEEK_BASE_URL'],
    [{ DEEPSEEK_MODEL: 42 }, 'DEEPSEEK_MODEL'],
  ] as const)('fails readiness closed for non-string optional provider fields', (providerOverride, invalidField) => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x', STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON: 'x',
      DEEPSEEK_API_KEY: 'x', REPORTS_BUCKET: {}, RESUME_BUCKET: {}, DB: {},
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
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x', STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON: 'x',
      DEEPSEEK_API_KEY: 'x', DEEPSEEK_BASE_URL: 'https://api.openai.com/v1',
      DEEPSEEK_MODEL: 'openai/gpt-4o-mini', REPORTS_BUCKET: {}, RESUME_BUCKET: {}, DB: {},
      RESEND_API_KEY: 'x', RESEND_FROM: 'x',
    });
    expect(readiness.missing).toEqual(['DEEPSEEK_BASE_URL']);
  });

  it('requires email delivery configuration before becoming ready', () => {
    const readiness = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x', STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON: 'x',
      DEEPSEEK_API_KEY: 'x', REPORTS_BUCKET: {}, RESUME_BUCKET: {}, DB: {},
    });
    expect(readiness.status).toBe('external_gate');
    expect(readiness.missing).toEqual(['RESEND_API_KEY', 'RESEND_FROM']);
    expect(readiness.integrations.in_site_pdf_download).toBe(true);
    expect(readiness.integrations.email_delivery).toBe(false);

    const configured = integrationReadiness({
      GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', SESSION_SECRET: 'x',
      STRIPE_TEST_SECRET_KEY: 'x', STRIPE_TEST_WEBHOOK_SECRET: 'x',
      STRIPE_TEST_PRICE_REPORT: 'x', STRIPE_TEST_PRICE_RESUME: 'x', STRIPE_TEST_PRICE_REPORT_TO_RESUME_ADDON: 'x',
      DEEPSEEK_API_KEY: 'x', REPORTS_BUCKET: {}, RESUME_BUCKET: {}, DB: {}, RESEND_API_KEY: 'x', RESEND_FROM: 'x',
    });
    expect(configured.status).toBe('configuration_ready');
    expect(configured.evidence).toBe('configuration_presence_only');
  });
});
