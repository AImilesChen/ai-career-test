import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  createReportPdf,
  createReportDownloadResponse,
  signDownloadToken,
  verifyDownloadToken,
} from '@/lib/server/reports';

describe('report PDFs', () => {
  it('creates a real PDF payload instead of markdown bytes', async () => {
    const bytes = await createReportPdf('# Career report\n\nTop match: Product Manager');
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it('always produces a useful report of at least 10 pages', async () => {
    const bytes = await createReportPdf('# Career report\n\nTop match: Product Manager');
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBeGreaterThanOrEqual(10);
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

  it('serves the same entitled PDF inline for the in-site viewer', () => {
    const response = createReportDownloadResponse(
      { body: new Uint8Array([37, 80, 68, 70, 45]), httpMetadata: { contentType: 'application/pdf' } },
      'AI Career Test Report.pdf',
      'inline',
    );
    expect(response.headers.get('content-disposition')).toBe('inline; filename="AI Career Test Report.pdf"');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'self'");
  });
});

describe('download tokens', () => {
  const secret = 'a'.repeat(32);

  it('signs and verifies', async () => {
    const token = await signDownloadToken('ast_1', 'reports/ast_1.pdf', secret);
    const verified = await verifyDownloadToken(token, secret);
    expect(verified).toEqual({ assessmentId: 'ast_1', r2Key: 'reports/ast_1.pdf', purpose: 'download' });
  });

  it('binds the short-lived in-site viewer purpose into the signature', async () => {
    const token = await signDownloadToken('ast_1', 'reports/ast_1.pdf', secret, Math.floor(Date.now() / 1000) + 600, 'viewer');
    await expect(verifyDownloadToken(token, secret)).resolves.toEqual({ assessmentId: 'ast_1', r2Key: 'reports/ast_1.pdf', purpose: 'viewer' });
    await expect(verifyDownloadToken(token.replace(':viewer:', ':download:'), secret)).resolves.toBeNull();
  });

  it('rejects tampered token', async () => {
    const token = await signDownloadToken('ast_1', 'reports/ast_1.pdf', secret);
    const tampered = token.replace('ast_1', 'ast_2');
    const verified = await verifyDownloadToken(tampered, secret);
    expect(verified).toBeNull();
  });

  it('rejects an explicitly expired token', async () => {
    const token = await signDownloadToken('ast_1', 'reports/ast_1.pdf', secret, 1);
    expect(await verifyDownloadToken(token, secret)).toBeNull();
  });
});
