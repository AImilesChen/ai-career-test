import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { createResumeApiClient, validateResumeFile } from './resume-api';

const pdf = (size = 32) => new File([new Uint8Array(size)], 'resume.pdf', { type: 'application/pdf' });

describe('resume API contract', () => {
  it('does not reopen a result queued for deletion', async () => {
    const api = createResumeApiClient('https://app.example', async () => Response.json({ id:'scan', status:'delete_queued' }));
    await expect(api.getScan('scan')).rejects.toMatchObject({ status:410, code:'delete_queued' });
  });
  it('accepts only PDF/DOCX files up to 10 MB', () => {
    expect(validateResumeFile(pdf())).toBeNull();
    expect(validateResumeFile(new File(['x'], 'resume.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }))).toBeNull();
    expect(validateResumeFile(new File(['x'], 'resume.txt', { type: 'text/plain' }))).toMatch(/PDF or DOCX/);
    expect(validateResumeFile(pdf(10 * 1024 * 1024 + 1))).toMatch(/10 MB/);
  });

  it.each([['recover', 2, 1], ['unavailable', 2, 0], ['invalid', 1, 0], ['scan failure', 1, 1]] as const)(
    'only retries transient upload confirmation once with the same key (%s)',
    async (scenario, expectedCompletions, expectedScans) => {
      const calls: string[] = [];
      const completeKeys: (string | null)[] = [];
      const client = createResumeApiClient('https://app.example', async (url, init) => {
        const step = String(url).split('/').pop()!;
        calls.push(step);
        if (step === 'uploads') return Response.json({ id: 'doc', checksum: 'sum' });
        if (step === 'complete') {
          completeKeys.push(new Headers(init?.headers).get('Idempotency-Key'));
          if (scenario === 'invalid') return Response.json({ code: 'parse_failed' }, { status: 422 });
          if (scenario === 'unavailable' || (scenario === 'recover' && completeKeys.length === 1))
            return new Response('Service Unavailable', { status: 503 });
          return Response.json({ id: 'parse', status: 'ready' });
        }
        if (scenario === 'scan failure') return new Response('Service Unavailable', { status: 503 });
        return Response.json({ id: 'scan', status: 'uploading' });
      });
      const run = client.createScan(pdf(), '', 'attempt', 'original');
      if (scenario === 'recover') await expect(run).resolves.toMatchObject({ id: 'scan' });
      else await expect(run).rejects.toMatchObject({ status: scenario === 'invalid' ? 422 : 503 });
      expect(completeKeys).toEqual(Array(expectedCompletions).fill('attempt:complete'));
      expect(calls).toEqual(['uploads', ...Array(expectedCompletions).fill('complete'), ...Array(expectedScans).fill('scans')]);
    },
  );

  it('uses the canonical staged upload, completion and scan workflow with idempotency', async () => {
    const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const text = String(url);
      if (text.endsWith('/uploads')) {
        expect(init?.body).toBeInstanceOf(FormData);
        expect(new Headers(init?.headers).get('Content-Type')).toBeNull();
        expect(new Headers(init?.headers).get('Content-Length')).toBeNull();
        expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('idem-1:upload');
        return Response.json({ id: 'upload-1', checksum: 'checksum-1', status: 'quarantined' });
      }
      if (text.endsWith('/complete')) return Response.json({ id: 'parse-1', status: 'ready' });
      expect(JSON.parse(String(init?.body))).toMatchObject({ documentId: 'upload-1', jobDescription: 'Product manager' });
      return Response.json({ id: 'scan-1', status: 'uploading' });
    });
    const api = createResumeApiClient('https://app.example', fetcher);
    await expect(api.createScan(pdf(), 'Product manager', 'idem-1')).resolves.toMatchObject({ id: 'scan-1' });
    expect(fetcher).toHaveBeenCalledWith('https://app.example/v1/resume/scans', expect.objectContaining({ method: 'POST' }));
  });

  it('rejects malformed scan responses instead of inventing success', async () => {
    const api = createResumeApiClient('https://app.example', async () => Response.json({ status: 'ready' }));
    await expect(api.getScan('bad')).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('parses the canonical backend error envelope', async () => {
    const api = createResumeApiClient('https://app.example', async () => Response.json({ error: { code: 'deleted', message: 'Gone' } }, { status: 410 }));
    await expect(api.getScan('gone')).rejects.toMatchObject({ status: 410, code: 'deleted' });
  });

  it('maps the canonical scan DTO without blind shape casts', async () => {
    const api = createResumeApiClient('https://app.example', async () => Response.json({
      id: 'scan-1', status: 'jd_mapped_result',
      diagnostic: { score: 74, issues: [{ code: 'missing_experience', severity: 'warning', message: 'Add Experience.' }], requirements: [{ id: 'req-1', term: 'analytics' }] },
      evidence: [{ id: 'ev-1', requirementId: 'req-1', resumeSpanIds: ['span-2'], state: 'supported', rationale: 'Found.' }],
      usage: { anonymousScans: { used: 1, limit: 1 }, atsScans: { used: 2, limit: 4 }, roleSlots: { used: 1, limit: 1 }, rescans: { used: 1, limit: 3 }, tailoring: { used: 1, limit: 3 }, exports: { used: 4, limit: 5 }, entitlementStatus: 'active' },
      lineage: { scanId: 'scan-1', documentId: 'doc-1' },
    }));
    await expect(api.getScan('scan-1')).resolves.toMatchObject({
      diagnosticScore: 74, jobDescriptionStatus: 'AVAILABLE',
      issues: [{ id: 'missing_experience', priority: 'high', title: 'Missing experience', detail: 'Add Experience.' }],
      evidence: [{ id: 'ev-1', label: 'analytics', jdRequirementId: 'req-1' }],
      usage: { anonymousScans: 1, anonymousScanLimit: 1, atsScans: 2, atsScanLimit: 4, roleSlots: 1, roleSlotLimit: 1, rescans: 1, rescanLimit: 3, tailoring: 1, tailoringLimit: 3, exports: 4, exportLimit: 5 },
    });
  });

  it('returns the canonical deletion job rather than a scan', async () => {
    const api = createResumeApiClient('https://app.example', async () => Response.json({ id: 'delete-1', scanId: 'scan-1', status: 'queued' }));
    await expect(api.deleteScan('scan-1', 'idem-delete')).resolves.toEqual({ id: 'delete-1', scanId: 'scan-1', status: 'queued' });
  });

  it('adds a job description to the existing scan through the canonical idempotent recovery endpoint', async () => {
    const fetcher = vi.fn(async () => Response.json({
      id: 'tailor:scan-1', scanId: 'scan-1', status: 'not_started', suggestions: [],
      inputs: { resume: 'ready', jobDescription: 'ready' }, context: { fileName: 'resume.pdf' },
      usage: { tailoring: { used: 0, limit: 3 } },
    }));
    const api = createResumeApiClient('https://app.example', fetcher);
    await expect(api.addJobDescription('scan-1', 'Product manager role', 'idem-jd')).resolves.toMatchObject({ inputs: { resume: 'ready', jobDescription: 'ready' }, usage: { tailoring: 0 } });
    expect(fetcher).toHaveBeenCalledWith('https://app.example/v1/resume/scans/scan-1', expect.objectContaining({
      method: 'PATCH', body: '{"jobDescription":"Product manager role"}',
      headers: expect.objectContaining({ 'Idempotency-Key': 'idem-jd' }),
    }));
  });

  it('maps the persistent needs-more-detail outcome and its user-facing evidence gaps', async () => {
    const api = createResumeApiClient('https://app.example', async () => Response.json({
      id: 'tailor:scan-1', scanId: 'scan-1', status: 'not_started', outcome: 'needs_more_detail', suggestions: [],
      matchedRequirements: [{ id: 'req-0', label: 'cross-functional collaboration', rationale: 'The source resume supports this requirement.' }],
      evidenceGaps: [{ id: 'gap-leadership', label: 'Team leadership experience and outcomes', state: 'missing_evidence', rationale: 'If this reflects your experience, add the project or situation, what you did, and the outcome.' }],
    }));
    await expect(api.getTailoring('scan-1')).resolves.toMatchObject({
      outcome: 'needs_more_detail',
      matchedRequirements: [{ id: 'req-0', label: 'cross-functional collaboration', rationale: 'The source resume supports this requirement.' }],
      evidenceGaps: [{ id: 'gap-leadership', label: 'Team leadership experience and outcomes', state: 'missing_evidence' }],
    });
  });

  it('sends only accept or reject decisions to the canonical suggestion endpoint', async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => Response.json({ id: 's-1', decision: JSON.parse(String(init?.body)).decision === 'accept' ? 'accepted' : 'rejected', versionId: 'ver-2', acceptedCount: 1 }));
    const api = createResumeApiClient('https://app.example', fetcher);
    await expect(api.decideSuggestion('s-1', 'accept', 'idem-2')).resolves.toMatchObject({ decision: 'accepted', versionId: 'ver-2' });
    expect(fetcher).toHaveBeenCalledWith('https://app.example/v1/resume/suggestions/s-1', expect.objectContaining({ method: 'PATCH', body: '{"decision":"accept"}' }));
  });

  it('normalizes same-origin relative export handles and rejects unsafe handles', async () => {
    const good = createResumeApiClient('https://app.example', async () => Response.json({ id: 'e-1', status: 'ready', downloadUrl: '/v1/resume/exports/e-1/download', expiresAt: '2999-07-24T00:00:00Z' }));
    await expect(good.createExport('version-1', 'modern', 'pdf', 'idem-3')).resolves.toMatchObject({ status: 'ready', url: 'https://app.example/v1/resume/exports/e-1/download' });
    const unsafe = createResumeApiClient('https://app.example', async () => Response.json({ id: 'e-1', status: 'ready', downloadUrl: 'https://evil.example/download', expiresAt: '2999-07-24T00:00:00Z' }));
    await expect(unsafe.createExport('version-1', 'modern', 'pdf', 'idem-4')).rejects.toBeInstanceOf(ApiError);
    const expired = createResumeApiClient('https://app.example', async () => Response.json({ id: 'e-2', status: 'ready', downloadUrl: '/v1/resume/exports/e-2/download', expiresAt: '2000-01-01T00:00:00Z' }));
    await expect(expired.createExport('version-1', 'modern', 'pdf', 'idem-5')).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('queries a recoverable export by the same idempotency key', async () => {
    const fetcher = vi.fn(async () => Response.json({
      requestId: 'export-request-123', state: 'retryable', fileGenerated: false,
      quotaDeducted: false, retryAllowed: true, errorCode: 'export_worker_interrupted',
      message: 'The interrupted request can be retried safely.',
    }));
    const api = createResumeApiClient('https://app.example', fetcher);
    await expect(api.getExportStatus('version-1', 'modern', 'pdf', 'export-request-123')).resolves.toMatchObject({
      requestId: 'export-request-123', state: 'retryable', fileGenerated: false, quotaDeducted: false, retryAllowed: true,
    });
    expect(fetcher).toHaveBeenCalledWith(
      'https://app.example/v1/resume/versions/version-1/exports?template=modern&format=pdf',
      expect.objectContaining({ method: 'GET', headers: expect.objectContaining({ 'Idempotency-Key': 'export-request-123' }) }),
    );
  });

  it('never contains a model-provider route', () => {
    const source = createResumeApiClient.toString();
    expect(source).not.toMatch(/openrouter|deepseek|openai/i);
  });
});
