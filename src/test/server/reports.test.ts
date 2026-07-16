import { describe, it, expect } from 'vitest';
import {
  buildReportPrompt,
  createReportPdf,
  createReportDownloadResponse,
  isReportFullyDelivered,
  normalizeReportText,
  reportJobWithAsset,
  signDownloadToken,
  verifyDownloadToken,
  validateReportContent,
} from '@/lib/server/reports';

describe('report PDFs', () => {
  it('creates a real PDF payload instead of markdown bytes', async () => {
    const bytes = await createReportPdf('# Career report\n\nTop match: Product Manager');
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(500);
  });

  it('normalizes common smart punctuation instead of replacing it with question marks', () => {
    expect(normalizeReportText('“Builder” — practical… • evidence')).toBe('"Builder" - practical... - evidence');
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
    expect(report).toContain('Daily tasks');
    expect(report).toContain('Salary and education notes');
    expect(report).not.toContain('ATS-ready resume direction pack');
    expect(resume).toContain('ATS-ready resume direction pack');
    expect(resume).toContain('headline');
    expect(resume).toContain('Cover Letter Direction');
    expect(resume).toContain('LinkedIn Positioning');
    expect(resume).toContain('Top 5 Career Matches');
  });

  it('rejects empty headings and accepts a substantive five-match report contract', () => {
    expect(() => validateReportContent('# Full Career Report\n## Executive Summary', 'report')).toThrow('report_content_incomplete');
    const matches = Array.from({ length: 5 }, (_, index) => [
      `### ${index + 1}. Career ${index + 1}`,
      'Fit rationale: This direction matches the measured work-style signals.',
      'Daily tasks: Research, planning, communication, and iterative delivery.',
      'Skills gap: Validate domain knowledge and build evidence through projects.',
      'Salary and education notes: Verify current local pay and credential requirements.',
      'AI impact: Use AI for drafts and analysis while retaining human judgment.',
    ].join('\n')).join('\n');
    const complete = [
      '# Full Career Report',
      '## Executive Summary',
      'The assessment indicates several grounded directions worth testing through small experiments.',
      '## Signal Profile',
      'The strongest signals combine structured analysis, communication, and practical execution.',
      '## Top 5 Career Matches',
      matches,
      '## 30/60/90-Day Roadmap',
      '30-day: Interview practitioners and complete one representative mini-project.',
      '60-day: Publish evidence, close one skill gap, and request structured feedback.',
      '90-day: Apply selectively, compare outcomes, and refine the target direction.',
      '## Limitations and Validation',
      'This report is exploratory, not deterministic advice; verify choices against real opportunities.',
    ].join('\n');
    expect(validateReportContent(complete, 'report')).toBe(complete);
    expect(() => validateReportContent(complete.replace('### 5. Career 5', '### 4. Career 5'), 'report')).toThrow('report_content_incomplete');
    expect(() => validateReportContent(complete.replace('## 30/60/90-Day Roadmap', '### 6. Extra Career\nFit rationale: Extra content should never be accepted here.\nDaily tasks: Extra content should never be accepted here.\nSkills gap: Extra content should never be accepted here.\nSalary and education notes: Extra content should never be accepted here.\nAI impact: Extra content should never be accepted here.\n## 30/60/90-Day Roadmap'), 'report')).toThrow('report_content_incomplete');
    expect(() => validateReportContent(complete.replace('Fit rationale: This direction matches the measured work-style signals.', 'Fit rationale: x'), 'report')).toThrow('report_content_incomplete');
    expect(() => validateReportContent(complete.replace('AI impact: Use AI for drafts and analysis while retaining human judgment.', ''), 'report')).toThrow('report_content_incomplete');

    const resumeComplete = [
      complete.replace('# Full Career Report', '# Resume Direction Pack'),
      '## Target Role Direction',
      'Prioritize one evidence-aligned target role while keeping a nearby alternative for testing.',
      '## ATS Headline',
      'Target role plus grounded strengths and an evidence-backed domain keyword.',
      '## Professional Summary',
      'A truthful summary framework that uses only verified experience and measurable evidence.',
      '## Core Skills and Keywords',
      'A role-specific keyword cluster to validate against current job descriptions.',
      '## Achievement Bullet Templates',
      'Improved [outcome] by [amount] through [verified action], using placeholders until evidenced.',
      '## Cover Letter Direction',
      'Connect verified motivation, relevant evidence, and the employer problem without invention.',
      '## LinkedIn Positioning',
      'Use a consistent target-role narrative supported by projects and validated skill evidence.',
      '## Interview Preparation',
      'Prepare concise examples covering decisions, collaboration, learning, and measurable outcomes.',
      '## 30-Day Application Plan',
      'Validate roles, tailor truthful materials, apply selectively, and review response quality weekly.',
    ].join('\n');
    expect(validateReportContent(resumeComplete, 'resume')).toBe(resumeComplete);
    expect(() => validateReportContent(resumeComplete.replace('# Resume Direction Pack', '# Full Career Report'), 'resume')).toThrow('report_content_incomplete');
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
