import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResumeUpload } from './ResumeUpload';
import { ResumeScanView } from './ResumeScanView';
import { TailoringReview } from './TailoringReview';
import { VersionExportView } from './VersionExportView';
import { resumeApi } from '@/lib/resume-api';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/resume-api', async (original) => {
  const actual = await original<typeof import('@/lib/resume-api')>();
  return { ...actual, resumeApi: { createScan: vi.fn(), getScan: vi.fn(), deleteScan: vi.fn(), getTailoring: vi.fn(), startTailoring: vi.fn(), decideSuggestion: vi.fn(), getVersion: vi.fn(), rescanVersion: vi.fn(), createExport: vi.fn() } };
});

const mocked = vi.mocked(resumeApi);
beforeEach(() => { vi.clearAllMocks(); });

describe('resume frontend contract states', () => {
  it('validates and submits a private PDF without a client-side model call', async () => {
    mocked.createScan.mockResolvedValue({ id: 'scan-1', status: 'uploading' });
    render(<ResumeUpload />);
    const file = new File(['resume'], 'resume.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/choose a pdf or docx/i), { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText(/target job description/i), { target: { value: 'Product manager role' } });
    fireEvent.click(screen.getByRole('button', { name: /start private scan/i }));
    await waitFor(() => expect(mocked.createScan).toHaveBeenCalledWith(file, 'Product manager role', expect.any(String)));
    expect(push).toHaveBeenCalledWith('/ats-resume-checker/scan/scan-1');
  });

  it('renders all four Evidence Map states from a real service response', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', evidence: [
      { id: '1', label: 'Roadmap', state: 'supported', rationale: 'Source span found' },
      { id: '2', label: 'Analytics', state: 'missing_wording', rationale: 'Evidence exists' },
      { id: '3', label: 'Revenue', state: 'missing_evidence', rationale: 'No factual source' },
      { id: '4', label: 'Leadership', state: 'ambiguous', rationale: 'Needs review' },
    ] });
    render(<ResumeScanView scanId="scan-1" />);
    await screen.findByRole('heading', { name: /requirements and source support/i });
    for (const state of ['Supported', 'Missing wording', 'Missing evidence', 'Ambiguous']) expect(screen.getByText(state)).toBeInTheDocument();
    expect(screen.getByText(/cannot create a claim/i)).toBeInTheDocument();
  });

  it('disables acceptance when provenance spans are absent', async () => {
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'ready', suggestions: [{ id: 'suggest-1', title: 'Claim', sourceText: 'Worked on product', proposedText: 'Led product', rationale: 'Needs source', resumeSpanIds: [], jdRequirementIds: ['jd-1'], decision: 'proposed' }] });
    render(<TailoringReview scanId="scan-1" />);
    const suggestions = await screen.findByRole('region', { name: 'Proposed resume edits' });
    const card = within(suggestions).getByText('Claim').closest('article');
    expect(card).not.toBeNull();
    expect(within(card!).getByText(/resume spans:.*missing — cannot accept/i)).toBeInTheDocument();
    expect(within(card!).getByRole('button', { name: 'Accept change' })).toBeDisabled();
  });

  it('merges a decision-only response and links the latest real version', async () => {
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'ready', versionId: 'version-1', suggestions: [{ id: 'suggest-1', title: 'Source: Worked on product', sourceText: 'Worked on product', proposedText: 'Led product', rationale: 'Grounded rewrite', resumeSpanIds: ['span-1'], jdRequirementIds: ['jd-1'], decision: 'proposed' }] });
    mocked.decideSuggestion.mockResolvedValue({ id: 'suggest-1', decision: 'accepted', versionId: 'version-2', acceptedCount: 1 });
    render(<TailoringReview scanId="scan-1" />);
    expect(await screen.findByRole('link', { name: 'Source Reference' })).toHaveAttribute('href', '#supported-evidence');
    fireEvent.click(screen.getByRole('button', { name: 'Accept change' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'accepted' })).toBeInTheDocument());
    expect(screen.getByText('Led product')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review version' })).toHaveAttribute('href', '/ats-resume-checker/scan/scan-1/versions/version-2');
  });

  it('exports only after the backend returns an authorized handle', async () => {
    mocked.getVersion.mockResolvedValue({ id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1 });
    mocked.createExport.mockResolvedValue({ id: 'export-1', status: 'ready', url: 'https://aicareertest.work/v1/resume/exports/export-1/download', expiresAt: '2026-07-24T00:00:00Z' });
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
    const link = await screen.findByRole('link', { name: /open authorized download/i });
    expect(link).toHaveAttribute('href', 'https://aicareertest.work/v1/resume/exports/export-1/download');
  });

  it('keeps failed exports fail closed without a download link', async () => {
    mocked.getVersion.mockResolvedValue({ id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1 });
    mocked.createExport.mockResolvedValue({ id: 'export-1', status: 'failed', message: 'The deterministic renderer rejected this document.' });
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download DOCX' }));
    expect(await screen.findByText('The deterministic renderer rejected this document.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /open authorized download/i })).not.toBeInTheDocument();
  });

  it('shows legal-hold conflicts and keeps the scan accessible when deletion is denied', async () => {
    const { ApiError } = await import('@/lib/api');
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'scan_ready', fileName: 'resume.pdf' });
    mocked.deleteScan.mockRejectedValue(new ApiError('Deletion is paused by a legal hold.', 409, 'legal_hold'));
    render(<ResumeScanView scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete scan data' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete scan data' }));
    expect(await screen.findByText('Deletion is paused by a legal hold.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'resume.pdf' })).toBeInTheDocument();
  });

  it('moves to a terminal queued state after deletion is accepted', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'scan_ready', fileName: 'resume.pdf' });
    mocked.deleteScan.mockResolvedValue({ id: 'delete-1', scanId: 'scan-1', status: 'queued' });
    render(<ResumeScanView scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete scan data' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete scan data' }));
    expect(await screen.findByRole('heading', { name: 'This scan has been deleted' })).toBeInTheDocument();
    expect(screen.getByText(/deletion is queued/i)).toBeInTheDocument();
  });

  it('renders revoked and deleted version states returned by the service', async () => {
    const { ApiError } = await import('@/lib/api');
    mocked.getVersion.mockRejectedValue(new ApiError('Pack access was revoked.', 403, 'entitlement_revoked'));
    const { unmount } = render(<VersionExportView scanId="scan-1" versionId="version-1" />);
    expect(await screen.findByText('Entitlement revoked')).toBeInTheDocument();
    unmount();
    vi.clearAllMocks();
    mocked.getVersion.mockRejectedValue(new ApiError('This version was deleted.', 410, 'deleted'));
    render(<VersionExportView scanId="scan-1" versionId="version-2" />);
    expect(await screen.findByText('Version deleted')).toBeInTheDocument();
  });
});
