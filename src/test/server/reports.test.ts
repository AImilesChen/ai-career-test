import { describe, it, expect } from 'vitest';
import {
  buildReportPrompt,
  createReportPdf,
  createReportDownloadResponse,
  isReportFullyDelivered,
  reportJobWithAsset,
  signDownloadToken,
  verifyDownloadToken,
} from '@/lib/server/reports';

describe('report PDFs', () => {
  it('creates a real PDF payload instead of markdown bytes', async () => {
    const bytes = await createReportPdf('# Career report\n\nTop match: Product Manager');
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it('serves the R2 object as an attachment with private cache headers', async () => {
    const body = new Uint8Array([37, 80, 68, 70, 45]);
    const response = createReportDownloadResponse(
      { body, httpMetadata: { contentType: 'application/pdf' } },
      'AI Career Test Report.pdf',
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toContain('attachment');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(body);
  });
});

describe('download tokens', () => {
  const secret = 'a'.repeat(32);

  it('binds a signed link to an exact report job and object', async () => {
    const token = await signDownloadToken('ast_1', 'job_1', 'reports/ast_1.pdf', secret);
    const verified = await verifyDownloadToken(token, secret);
    expect(verified).toEqual({ assessmentId: 'ast_1', jobId: 'job_1', r2Key: 'reports/ast_1.pdf' });
  });

  it('rejects tampered token', async () => {
    const token = await signDownloadToken('ast_1', 'job_1', 'reports/ast_1.pdf', secret);
    const tampered = token.replace('ast_1', 'ast_2');
    expect(await verifyDownloadToken(tampered, secret)).toBeNull();
  });

  it('rejects an explicitly expired token', async () => {
    const token = await signDownloadToken('ast_1', 'job_1', 'reports/ast_1.pdf', secret, 1);
    expect(await verifyDownloadToken(token, secret)).toBeNull();
  });
});

describe('paid product contracts', () => {
  it('keeps the two paid plans materially different', () => {
    const report = buildReportPrompt({ scoring: {} }, 'report');
    const resume = buildReportPrompt({ scoring: {} }, 'resume');
    expect(report).toContain('career report');
    expect(report).not.toContain('ATS-ready resume direction pack');
    expect(resume).toContain('ATS-ready resume direction pack');
    expect(resume).toContain('headline');
  });

  it('uses the persisted asset key for automatic email delivery', () => {
    const ready = reportJobWithAsset({
      id: 'job_1', assessmentId: 'ast_1', orderId: 'ord_1', plan: 'report', reportVersion: 'v1',
      status: 'generating', message: null, r2Key: null, deliveryStatus: 'pending', deliveryError: null,
      deliveredAt: null, createdAt: '2026-01-01', updatedAt: '2026-01-01',
    }, 'reports/ord_1.pdf');
    expect(ready).toMatchObject({ status: 'ready', r2Key: 'reports/ord_1.pdf' });
  });

  it('only treats PDF plus sent email as full delivery', () => {
    expect(isReportFullyDelivered({ status: 'ready', deliveryStatus: 'sent' })).toBe(true);
    expect(isReportFullyDelivered({ status: 'ready', deliveryStatus: 'failed' })).toBe(false);
    expect(isReportFullyDelivered({ status: 'failed', deliveryStatus: 'sent' })).toBe(false);
  });
});
