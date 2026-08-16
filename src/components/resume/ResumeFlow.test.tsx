import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResumeUpload } from './ResumeUpload';
import { ResumeScanView } from './ResumeScanView';
import { TailoringReview } from './TailoringReview';
import { VersionExportView } from './VersionExportView';
import { resumeApi } from '@/lib/resume-api';
import { ApiError } from '@/lib/api';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/resume-api', async (original) => {
  const actual = await original<typeof import('@/lib/resume-api')>();
  return { ...actual, resumeApi: { createScan: vi.fn(), getScan: vi.fn(), deleteScan: vi.fn(), addJobDescription: vi.fn(), getTailoring: vi.fn(), startTailoring: vi.fn(), decideSuggestion: vi.fn(), getVersion: vi.fn(), rescanVersion: vi.fn(), createExport: vi.fn(), getExportStatus: vi.fn(), getResumeHealth: vi.fn(), createResumeHealth: vi.fn(), enhanceResumeHealth: vi.fn() } };
});

const mocked = vi.mocked(resumeApi);
const healthFixture = {
  id: 'health-scan-1', scanId: 'scan-1', status: 'ready' as const, aiStatus: 'not_requested' as const,
  rulesVersion: 'resume-health-v2.1', hasJobDescription: false,
  targetContext: { status: 'NOT_AVAILABLE_NO_JD' as const, message: 'No job description was provided.' },
  summary: { total: 0, high: 0, medium: 0, low: 0 },
  snapshot: {
    sections: ['Experience'],
    metrics: { wordCount: 80, bulletCount: 2, quantifiedStatementCount: 1, datedEntryCount: 1 },
    highlights: ['Built analytics used by 12 teams.'],
    strengths: [{ code: 'quantified_impact', title: 'Quantified impact is visible', detail: 'Specific result found.', evidence: ['Built analytics used by 12 teams.'] }],
  },
  findings: [],
};
beforeEach(() => {
  vi.resetAllMocks();
  mocked.getTailoring.mockResolvedValue({ id: 'tailor-default', scanId: 'scan-1', status: 'not_started', suggestions: [] });
  mocked.getResumeHealth.mockResolvedValue(healthFixture);
});

describe('resume frontend contract states', () => {
  it('validates and submits a private PDF without a client-side model call', async () => {
    mocked.createScan.mockResolvedValue({ id: 'scan-1', status: 'uploading' });
    render(<ResumeUpload />);
    expect(screen.getByText(/selected resume passages and extracted requirement terms are sent to the official DeepSeek API/i)).toBeInTheDocument();
    const file = new File(['resume'], 'resume.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/choose a pdf or docx/i), { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText(/target job description/i), { target: { value: 'Product manager role' } });
    fireEvent.click(screen.getByRole('button', { name: /start private scan/i }));
    await waitFor(() => expect(mocked.createScan).toHaveBeenCalledWith(file, 'Product manager role', expect.any(String)));
    expect(push).toHaveBeenCalledWith('/ats-resume-checker/scan/scan-1');
  });

  it('renders all four Evidence Map states from a real service response', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', jobDescriptionStatus: 'AVAILABLE', evidence: [
      { id: '1', label: 'Roadmap', state: 'supported', rationale: 'Source span found' },
      { id: '2', label: 'Analytics', state: 'missing_wording', rationale: 'Evidence exists' },
      { id: '3', label: 'Revenue', state: 'missing_evidence', rationale: 'No factual source' },
      { id: '4', label: 'Leadership', state: 'ambiguous', rationale: 'Needs review' },
    ] });
    render(<ResumeScanView scanId="scan-1" />);
    await screen.findByRole('heading', { name: /target requirements and resume evidence/i });
    for (const state of ['Supported', 'Missing wording', 'Missing evidence', 'Ambiguous']) expect(screen.getByText(state)).toBeInTheDocument();
    expect(screen.getByText(/cannot create a claim/i)).toBeInTheDocument();
  });

  it('keeps tailoring actions clear and makes supported evidence discoverable', async () => {
    mocked.getScan.mockResolvedValue({
      id: 'scan-1',
      status: 'jd_mapped_result',
      jobDescriptionStatus: 'AVAILABLE',
      usage: { tailoring: 0 },
      evidence: [
        ...Array.from({ length: 16 }, (_, index) => ({ id: `supported-${index}`, label: `Supported ${index + 1}`, state: 'supported' as const, rationale: 'Source span found' })),
        { id: 'gap-1', label: 'Full-stack delivery', state: 'missing_evidence', rationale: 'No factual source' },
      ],
    });
    render(<ResumeScanView scanId="scan-1" />);

    const action = await screen.findByRole('button', { name: /^generate tailored resume$/i });
    const evidenceGrid = document.querySelector('.resume-v5-evidence-grid');
    expect(evidenceGrid).not.toBeNull();
    expect(action.compareDocumentPosition(evidenceGrid as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('3 of 3 tailoring uses remaining')).toBeInTheDocument();

    const compactAction = screen.getByTestId('resume-tailoring-compact-action');
    expect(compactAction).toHaveTextContent('Ready to tailor · 3 remaining');
    expect(compactAction.querySelector('button')).toHaveTextContent('Generate tailored resume');
    expect(compactAction).not.toHaveTextContent('Edit job description');

    expect(screen.getByText('Supported 1')).toBeInTheDocument();
    expect(screen.getByText('Supported 3')).toBeInTheDocument();
    expect(screen.queryByText('Supported 4')).not.toBeInTheDocument();
    const viewAll = screen.getByRole('button', { name: /view all 16 supported requirements/i });
    expect(viewAll).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(viewAll);
    expect(screen.getByText('Supported 16')).toBeInTheDocument();
    const showLess = screen.getByRole('button', { name: /show fewer supported requirements/i });
    expect(showLess).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(showLess);
    expect(screen.queryByText('Supported 4')).not.toBeInTheDocument();

    expect(screen.getByText('Full-stack delivery')).toBeInTheDocument();
    expect(screen.getByText('Will not be added')).toBeInTheDocument();
    expect(screen.queryByText('No items in this evidence class.')).not.toBeInTheDocument();
  });

  it('shows the account ATS scan allowance without legacy role or rescan counters', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'scan_ready', fileName: 'resume.pdf', usage: { atsScans: 4, atsScanLimit: 14 } });
    render(<ResumeScanView scanId="scan-1" />);
    expect(await screen.findByText('ATS scans used')).toBeInTheDocument();
    expect(screen.getByText('4 / 14')).toBeInTheDocument();
    expect(screen.queryByText(/role \/ JD slot/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/re-scans/i)).not.toBeInTheDocument();
  });

  it('starts tailoring directly from the ATS result and opens review only after suggestions are saved', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', fileName: 'resume.pdf', jobDescriptionStatus: 'AVAILABLE', usage: { tailoring: 0 } });
    mocked.startTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'ready', suggestions: [{ id: 'suggest-1', title: 'Source', sourceText: 'Built analytics workflows.', proposedText: 'Improved analytics workflows.', rationale: 'Clearer wording.', resumeSpanIds: ['span-1'], jdRequirementIds: ['analytics'], decision: 'proposed' }], usage: { tailoring: 1 } });
    render(<ResumeScanView scanId="scan-1" />);
    const action = await screen.findByRole('button', { name: /^generate tailored resume$/i });
    expect(screen.queryByRole('link', { name: /start tailoring/i })).not.toBeInTheDocument();
    fireEvent.click(action);
    await waitFor(() => expect(mocked.startTailoring).toHaveBeenCalledWith('scan-1', expect.any(String)));
    expect(push).toHaveBeenCalledWith('/ats-resume-checker/scan/scan-1/tailor');
  });

  it('keeps the ATS result visible and makes a bounded retry visibly progress', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', fileName: 'resume.pdf', jobDescriptionStatus: 'AVAILABLE', usage: { tailoring: 0 }, evidence: [] });
    let finishRetry!: (value: Awaited<ReturnType<typeof resumeApi.startTailoring>>) => void;
    mocked.startTailoring
      .mockRejectedValueOnce(new ApiError('We could not generate a validated draft. Your allowance was not used.', 503, 'resume_ai_no_safe_suggestions'))
      .mockImplementationOnce(() => new Promise((resolve) => { finishRetry = resolve; }));
    render(<ResumeScanView scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate tailored resume/i }));
    const status = await screen.findByRole('alert');
    expect(status).toHaveTextContent('We couldn’t generate a validated draft');
    expect(status).toHaveTextContent('No use deducted');
    expect(status).toHaveFocus();
    expect(screen.getByRole('heading', { name: /target requirements and resume evidence/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /upload updated resume/i })).not.toBeInTheDocument();
    const retry = within(status).getByRole('button', { name: /try generation again/i });
    expect(retry).toBeEnabled();
    expect(within(status).getByRole('button', { name: /edit job description/i })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByText(/improve experience and outcomes|build experience and outcomes|using experience and outcomes/i)).not.toBeInTheDocument();

    fireEvent.click(retry);
    const pending = await screen.findByRole('button', { name: /generating and validating/i });
    expect(pending).toBeDisabled();
    const retryProgress = screen.getByRole('status');
    expect(retryProgress).toHaveTextContent('Generating and validating your draft');
    expect(within(retryProgress).getByRole('button', { name: /generating and validating/i })).toBe(pending);
    expect(mocked.startTailoring).toHaveBeenCalledTimes(2);
    fireEvent.click(pending);
    expect(mocked.startTailoring).toHaveBeenCalledTimes(2);

    finishRetry({ id: 'tailor-1', scanId: 'scan-1', status: 'ready', suggestions: [{ id: 'suggest-1', title: 'Source', sourceText: 'Built analytics workflows.', proposedText: 'Improved analytics workflows.', rationale: 'Clearer wording.', resumeSpanIds: ['span-1'], jdRequirementIds: ['analytics'], decision: 'proposed' }], usage: { tailoring: 1 } });
    await waitFor(() => expect(push).toHaveBeenCalledWith('/ats-resume-checker/scan/scan-1/tailor'));
  });

  it('keeps the ATS result visible and blocks blind retries after an unresolved generation failure', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', fileName: 'resume.pdf', jobDescriptionStatus: 'AVAILABLE', usage: { tailoring: 0 } });
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('The request timed out.', 0, 'timeout'));
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', suggestions: [], usage: { tailoring: 0 } });
    render(<ResumeScanView scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate tailored resume/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The generation request timed out');
    expect(alert).toHaveTextContent('Usage could not be confirmed');
    expect(within(alert).getByRole('button', { name: /check latest status/i })).toBeEnabled();
    expect(within(alert).queryByRole('button', { name: /try generation again/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /target requirements and resume evidence/i })).toBeInTheDocument();
  });

  it('adds a missing JD and generates from the ATS result in one explicit action', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'no_jd_result', fileName: 'resume.pdf', jobDescriptionStatus: 'NOT_AVAILABLE_NO_JD', usage: { tailoring: 0 } });
    mocked.addJobDescription.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', targetChanged: true, suggestions: [], inputs: { resume: 'ready', jobDescription: 'ready' }, usage: { tailoring: 0 } });
    mocked.startTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'ready', suggestions: [{ id: 'suggest-1', title: 'Source', sourceText: 'Built analytics.', proposedText: 'Improved analytics.', rationale: 'Clearer.', resumeSpanIds: ['span-1'], jdRequirementIds: ['analytics'], decision: 'proposed' }], usage: { tailoring: 1 } });
    render(<ResumeScanView scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /add a job description to tailor/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /target job description/i }), { target: { value: 'Senior product manager responsible for analytics.' } });
    fireEvent.click(screen.getByRole('button', { name: /save jd and generate suggestions/i }));
    await waitFor(() => expect(mocked.addJobDescription).toHaveBeenCalledWith('scan-1', 'Senior product manager responsible for analytics.', expect.any(String)));
    await waitFor(() => expect(mocked.startTailoring).toHaveBeenCalledWith('scan-1', expect.any(String)));
    expect(push).toHaveBeenCalledWith('/ats-resume-checker/scan/scan-1/tailor');
  });

  it('refreshes the canonical Evidence Map after saving a new job description', async () => {
    mocked.getScan
      .mockResolvedValueOnce({ id: 'scan-1', status: 'no_jd_result', fileName: 'resume.pdf', jobDescriptionStatus: 'NOT_AVAILABLE_NO_JD', evidence: [], usage: { tailoring: 0 } })
      .mockResolvedValueOnce({ id: 'scan-1', status: 'jd_mapped_result', fileName: 'resume.pdf', jobDescriptionStatus: 'AVAILABLE', evidence: [{ id: 'jd-1', label: 'Lifecycle ownership', state: 'missing_wording', rationale: 'Source evidence can be clarified.' }], usage: { tailoring: 0 } });
    mocked.addJobDescription.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', targetChanged: true, suggestions: [], inputs: { resume: 'ready', jobDescription: 'ready' }, usage: { tailoring: 0 } });
    mocked.startTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', outcome: 'needs_more_detail', suggestions: [], usage: { tailoring: 0 } });
    render(<ResumeScanView scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /add a job description to tailor/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /target job description/i }), { target: { value: 'Own the product lifecycle and align launch priorities.' } });
    fireEvent.click(screen.getByRole('button', { name: /save jd and generate suggestions/i }));
    expect(await screen.findByText('Lifecycle ownership')).toBeInTheDocument();
    expect(mocked.getScan).toHaveBeenCalledTimes(2);
    expect(mocked.getScan.mock.invocationCallOrder[1]).toBeLessThan(mocked.startTailoring.mock.invocationCallOrder[0]);
  });

  it('restores a persisted no-rewrite outcome on the ATS result after remount', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', fileName: 'resume.pdf', jobDescriptionStatus: 'AVAILABLE', usage: { tailoring: 0 } });
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', outcome: 'already_matched', suggestions: [], usage: { tailoring: 0 } });
    render(<ResumeScanView scanId="scan-1" />);
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Your resume already supports this target well');
    expect(within(status).getByRole('link', { name: /review evidence map/i })).toHaveAttribute('href', '#resume-evidence-map');
    expect(within(status).queryByRole('link', { name: /upload updated resume/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generate tailored resume/i })).not.toBeInTheDocument();
  });

  it('restores saved suggestions as a review action instead of offering another generation', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', fileName: 'resume.pdf', jobDescriptionStatus: 'AVAILABLE', usage: { tailoring: 1 } });
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'ready', suggestions: [{ id: 'suggest-1', title: 'Source', sourceText: 'Built analytics.', proposedText: 'Improved analytics.', rationale: 'Clearer.', resumeSpanIds: ['span-1'], jdRequirementIds: ['analytics'], decision: 'proposed' }], usage: { tailoring: 1 } });
    render(<ResumeScanView scanId="scan-1" />);
    const review = await screen.findByRole('button', { name: /review tailored suggestions/i });
    fireEvent.click(review);
    expect(push).toHaveBeenCalledWith('/ats-resume-checker/scan/scan-1/tailor');
    expect(mocked.startTailoring).not.toHaveBeenCalled();
  });

  it('renders a fresh quota-exhausted response instead of silently reopening generation', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', fileName: 'resume.pdf', jobDescriptionStatus: 'AVAILABLE', usage: { tailoring: 2 } });
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'quota_exhausted', suggestions: [], usage: { tailoring: 3 } });
    render(<ResumeScanView scanId="scan-1" />);
    expect(await screen.findByRole('status')).toHaveTextContent('No tailoring uses remain');
    expect(screen.getByText('3 / 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generate tailored resume/i })).not.toBeInTheDocument();
  });

  it('continues generation after a missing-JD save timeout when canonical state confirms the JD was saved', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'no_jd_result', fileName: 'resume.pdf', jobDescriptionStatus: 'NOT_AVAILABLE_NO_JD', usage: { tailoring: 0 } });
    mocked.addJobDescription.mockRejectedValueOnce(new ApiError('The request timed out.', 0, 'timeout'));
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', suggestions: [], inputs: { resume: 'ready', jobDescription: 'ready' }, usage: { tailoring: 0 } });
    mocked.startTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'ready', suggestions: [{ id: 'suggest-1', title: 'Source', sourceText: 'Built analytics.', proposedText: 'Improved analytics.', rationale: 'Clearer.', resumeSpanIds: ['span-1'], jdRequirementIds: ['analytics'], decision: 'proposed' }], usage: { tailoring: 1 } });
    render(<ResumeScanView scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /add a job description to tailor/i }));
    const textbox = screen.getByRole('textbox', { name: /target job description/i });
    expect(textbox).toHaveFocus();
    fireEvent.change(textbox, { target: { value: 'Senior product manager responsible for analytics.' } });
    fireEvent.click(screen.getByRole('button', { name: /save jd and generate suggestions/i }));
    await waitFor(() => expect(mocked.startTailoring).toHaveBeenCalledOnce());
    expect(push).toHaveBeenCalledWith('/ats-resume-checker/scan/scan-1/tailor');
  });

  it('treats a recorded outcome with a failed refresh as no-use pending status, not a retry invitation', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'jd_mapped_result', fileName: 'resume.pdf', jobDescriptionStatus: 'AVAILABLE', usage: { tailoring: 0 } });
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('Comparison completed.', 409, 'resume_ai_outcome_recorded'));
    mocked.getTailoring.mockRejectedValue(new ApiError('Refresh failed.', 0, 'network_error'));
    render(<ResumeScanView scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate tailored resume/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No use deducted');
    expect(within(alert).getByRole('button', { name: /check latest status/i })).toBeEnabled();
    expect(within(alert).queryByRole('button', { name: /try generation again/i })).not.toBeInTheDocument();
  });

  it('starts DeepSeek tailoring from the empty state and shows validated AI suggestions', async () => {
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', suggestions: [], usage: { tailoring: 0 } });
    mocked.startTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'ready', generation: { provider: 'DeepSeek', model: 'deepseek-v4-pro', validated: true }, suggestions: [{ id: 'suggest-1', title: 'Source: Reduced latency', sourceText: 'Reduced latency by 35%.', proposedText: 'Improved service performance, reducing latency by 35%.', rationale: 'Clarifies impact. Evidence and factual-claim checks passed.', resumeSpanIds: ['span-1'], jdRequirementIds: ['performance'], decision: 'proposed' }], usage: { tailoring: 1 } });
    render(<TailoringReview scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate ai suggestions/i }));
    await waitFor(() => expect(mocked.startTailoring).toHaveBeenCalledOnce());
    expect(await screen.findByText(/AI-generated · verified against your resume/i)).toBeInTheDocument();
    expect(screen.getByText('Improved service performance, reducing latency by 35%.')).toBeInTheDocument();
  });

  it('names an invalid provider response and gives a truthful no-use retry state', async () => {
    const ready = { id: 'tailor-1', scanId: 'scan-1', status: 'not_started' as const, suggestions: [], inputs: { resume: 'ready' as const, jobDescription: 'ready' as const }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 0 } };
    mocked.getTailoring.mockResolvedValue(ready);
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('AI tailoring is temporarily unavailable. Your allowance was not used.', 503, 'resume_ai_invalid_response'));
    render(<TailoringReview scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate ai suggestions/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('DeepSeek returned an unusable response');
    expect(alert).toHaveTextContent('No suggestions were saved');
    expect(alert).toHaveTextContent('No use deducted · 3 of 3 remaining');
    expect(alert).toHaveTextContent('It is safe to try generation again');
    expect(within(alert).getByRole('button', { name: /try generation again/i })).toBeEnabled();
    expect(within(alert).getByRole('button', { name: /edit target job description/i })).toBeEnabled();
    expect(screen.queryByText('What you get')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /tailoring steps/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/could not confirm the final generation status/i)).not.toBeInTheDocument();
  });

  it.each([
    ['network_error', 'The connection was interrupted'],
    ['timeout', 'The generation request timed out'],
    ['idempotency_in_progress', 'Generation is still processing'],
    ['invalid_response', 'The service returned an invalid response'],
  ])('does not infer a safe retry for unresolved %s failures', async (code, title) => {
    const ready = { id: 'tailor-1', scanId: 'scan-1', status: 'not_started' as const, suggestions: [], inputs: { resume: 'ready' as const, jobDescription: 'ready' as const }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 0 } };
    mocked.getTailoring.mockResolvedValue(ready);
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('Original request error.', code === 'idempotency_in_progress' ? 409 : 0, code));
    render(<TailoringReview scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate ai suggestions/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveTextContent('Usage could not be confirmed');
    expect(alert).toHaveTextContent('Do not retry until the latest status is confirmed');
    expect(within(alert).queryByRole('button', { name: /try generation again/i })).not.toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: /check latest status/i })).toBeEnabled();
  });

  it('keeps an unresolved failure protected when the latest state is still not started', async () => {
    const ready = { id: 'tailor-1', scanId: 'scan-1', status: 'not_started' as const, suggestions: [], inputs: { resume: 'ready' as const, jobDescription: 'ready' as const }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 0 } };
    mocked.getTailoring.mockResolvedValue(ready);
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('The request timed out.', 0, 'timeout'));
    render(<TailoringReview scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate ai suggestions/i }));
    fireEvent.click(await screen.findByRole('button', { name: /check latest status/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The generation request timed out');
    expect(screen.queryByRole('button', { name: /generate ai suggestions/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try generation again/i })).not.toBeInTheDocument();
  });

  it('keeps an unresolved failure protected when editing is cancelled', async () => {
    const ready = { id: 'tailor-1', scanId: 'scan-1', status: 'not_started' as const, suggestions: [], inputs: { resume: 'ready' as const, jobDescription: 'ready' as const }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 0 } };
    mocked.getTailoring.mockResolvedValue(ready);
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('The request timed out.', 0, 'timeout'));
    render(<TailoringReview scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate ai suggestions/i }));
    fireEvent.click(await screen.findByRole('button', { name: /edit target job description/i }));
    fireEvent.click(await screen.findByRole('button', { name: /cancel/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The generation request timed out');
    expect(screen.queryByRole('button', { name: /generate ai suggestions/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try generation again/i })).not.toBeInTheDocument();
  });

  it('keeps an unresolved failure protected when the saved target is unchanged', async () => {
    const ready = { id: 'tailor-1', scanId: 'scan-1', status: 'not_started' as const, suggestions: [], inputs: { resume: 'ready' as const, jobDescription: 'ready' as const }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 0 } };
    mocked.getTailoring.mockResolvedValue(ready);
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('The request timed out.', 0, 'timeout'));
    mocked.addJobDescription.mockResolvedValueOnce({ ...ready, targetChanged: false });
    render(<TailoringReview scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate ai suggestions/i }));
    fireEvent.click(await screen.findByRole('button', { name: /edit target job description/i }));
    fireEvent.change(await screen.findByRole('textbox', { name: /target job description/i }), { target: { value: 'The same saved job description' } });
    fireEvent.click(screen.getByRole('button', { name: /save job description/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The generation request timed out');
    expect(screen.queryByRole('button', { name: /generate ai suggestions/i })).not.toBeInTheDocument();
  });

  it('unlocks generation only after the server confirms the target changed', async () => {
    const ready = { id: 'tailor-1', scanId: 'scan-1', status: 'not_started' as const, suggestions: [], inputs: { resume: 'ready' as const, jobDescription: 'ready' as const }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 0 } };
    mocked.getTailoring.mockResolvedValue(ready);
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('The request timed out.', 0, 'timeout'));
    mocked.addJobDescription.mockResolvedValueOnce({ ...ready, targetChanged: true });
    render(<TailoringReview scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate ai suggestions/i }));
    fireEvent.click(await screen.findByRole('button', { name: /edit target job description/i }));
    fireEvent.change(await screen.findByRole('textbox', { name: /target job description/i }), { target: { value: 'A different target job description' } });
    fireEvent.click(screen.getByRole('button', { name: /save job description/i }));
    expect(await screen.findByRole('button', { name: /generate ai suggestions/i })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a persistent, actionable no-improvement state without implying a system failure', async () => {
    mocked.getTailoring
      .mockResolvedValueOnce({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', suggestions: [], usage: { tailoring: 0 } })
      .mockResolvedValueOnce({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', outcome: 'needs_more_detail', suggestions: [], context: { fileName: 'resume.pdf' }, inputs: { resume: 'ready', jobDescription: 'ready' }, usage: { tailoring: 0 }, evidenceGaps: [
        { id: 'gap-ai-delivery', label: 'AI product definition and delivery', state: 'missing_evidence', rationale: 'If this reflects your experience, add the AI product or feature, your responsibility, and the outcome.' },
        { id: 'gap-user-discovery', label: 'User discovery and engagement', state: 'missing_evidence', rationale: 'If this reflects your experience, add who you learned from, what you discovered, and what changed.' },
      ] });
    mocked.startTailoring.mockRejectedValueOnce(new ApiError('The comparison completed without a validated rewrite. Your allowance was not used.', 409, 'resume_ai_outcome_recorded'));
    render(<TailoringReview scanId="scan-1" />);
    fireEvent.click(await screen.findByRole('button', { name: /generate ai suggestions/i }));
    const outcome = await screen.findByRole('status');
    expect(screen.getByRole('heading', { name: /we need a little more detail to tailor your resume/i })).toBeInTheDocument();
    expect(outcome).toHaveTextContent(/no credit used · 3 credits remaining/i);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generate ai suggestions/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /help us tailor your resume/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /edit target job description/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /review scan results/i })).toHaveAttribute('href', '/ats-resume-checker/scan/scan-1');
    expect(screen.queryByRole('region', { name: /tailoring readiness/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /tailoring steps/i })).not.toBeInTheDocument();
  });

  it('restores an already-matched result without offering a meaningless rerun', async () => {
    mocked.getTailoring.mockResolvedValueOnce({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', outcome: 'already_matched', suggestions: [], context: { fileName: 'resume.pdf' }, inputs: { resume: 'ready', jobDescription: 'ready' }, usage: { tailoring: 0 }, matchedRequirements: [
      { id: 'req-1', label: 'Product delivery', rationale: 'Supported by the source resume.' },
    ], evidenceGaps: [] });
    render(<TailoringReview scanId="scan-1" />);
    expect(await screen.findByRole('heading', { name: /your resume already matches this role well/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/no credit used · 3 credits remaining/i);
    expect(screen.queryByRole('button', { name: /generate ai suggestions|try again/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /tailoring steps/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /review resume evidence/i })).toHaveAttribute('href', '/ats-resume-checker/scan/scan-1');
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
    expect(await screen.findByRole('link', { name: 'Source Reference' })).toHaveAttribute('href', '#evidence-span-1');
    fireEvent.click(screen.getByRole('button', { name: 'Accept change' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'accepted' })).toBeInTheDocument());
    expect(screen.getByText('Led product')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create tailored resume' })).toHaveAttribute('href', '/ats-resume-checker/scan/scan-1/versions/version-2');
  });

  it('makes review progress, exact evidence, allowance rules and privacy details readable', async () => {
    mocked.getTailoring.mockResolvedValue({
      id: 'tailor-1', scanId: 'scan-1', status: 'ready', versionId: 'version-1',
      generation: { provider: 'DeepSeek', model: 'deepseek-v4-pro', validated: true }, usage: { tailoring: 1 },
      suggestions: [
        { id: 'suggest-1', title: 'Source: Improved analytics', sourceText: 'Built analytics workflows.', proposedText: 'Improved analytics workflows.', rationale: 'Uses a stronger supported verb.', resumeSpanIds: ['span-16'], jdRequirementIds: ['jd-1'], jdRequirementLabels: ['analytics'], decision: 'proposed' },
        { id: 'suggest-2', title: 'Source: Reduced latency', sourceText: 'Reduced latency by 35%.', proposedText: 'Improved service performance, reducing latency by 35%.', rationale: 'Clarifies impact.', resumeSpanIds: ['span-17'], jdRequirementIds: ['jd-2'], jdRequirementLabels: ['performance'], decision: 'accepted' },
      ],
    });
    render(<TailoringReview scanId="scan-1" />);
    expect(await screen.findByText('AI-generated · verified against your resume')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 reviewed · 1 pending')).toBeInTheDocument();
    const history = screen.getByRole('region', { name: 'Decision history' });
    expect(history).toHaveTextContent('Accepted1');
    expect(history).toHaveTextContent('Rejected0');
    expect(history).toHaveTextContent('Pending1');
    expect(screen.getByText('Suggestion 1 of 2')).toBeInTheDocument();
    expect(screen.getByText('Suggestion 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recommended rewrites', level: 1 })).toBeInTheDocument();
    const matched = screen.getByRole('region', { name: 'Matched job requirements' });
    expect(matched).toHaveTextContent('analytics');
    expect(matched).toHaveTextContent('performance');
    const reviewedDetails = screen.getByText('Accepted change · View details').closest('details');
    expect(reviewedDetails).not.toHaveAttribute('open');
    expect(screen.getAllByRole('link', { name: 'Source Reference' })[0]).toHaveAttribute('href', '#evidence-span-16');
    expect(document.getElementById('evidence-span-16')).toBeInTheDocument();
    expect(screen.getByText('1 of 3 tailoring runs used')).toBeInTheDocument();
    expect(screen.getByText(/accepting or rejecting suggestions uses no additional allowance/i)).toBeInTheDocument();
    expect(screen.getByText('Privacy details').closest('details')).not.toHaveAttribute('open');
  });

  it('keeps a general scan on the ATS result and offers an inline JD recovery action', async () => {
    mocked.getScan.mockResolvedValue({ id: 'scan-1', status: 'no_jd_result', fileName: 'resume.pdf', jobDescriptionStatus: 'NOT_AVAILABLE_NO_JD' });
    render(<ResumeScanView scanId="scan-1" />);
    expect(await screen.findByRole('button', { name: /add a job description to tailor/i })).toBeEnabled();
    expect(screen.queryByRole('link', { name: /start tailoring/i })).not.toBeInTheDocument();
  });

  it('adds a missing JD to the existing scan without generating or consuming another use', async () => {
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', suggestions: [], inputs: { resume: 'ready', jobDescription: 'missing' }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 0 } });
    mocked.addJobDescription.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', suggestions: [], inputs: { resume: 'ready', jobDescription: 'ready' }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 0 } });
    render(<TailoringReview scanId="scan-1" />);
    expect(await screen.findByRole('heading', { name: /add a job description to continue/i })).toBeInTheDocument();
    expect(screen.getByText('resume.pdf')).toBeInTheDocument();
    expect(screen.getByText(/your tailoring allowance has not been used/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generate ai suggestions/i })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Target job description' }), { target: { value: 'Senior product manager responsible for roadmap and analytics.' } });
    fireEvent.click(screen.getByRole('button', { name: /save job description/i }));
    await waitFor(() => expect(mocked.addJobDescription).toHaveBeenCalledWith('scan-1', 'Senior product manager responsible for roadmap and analytics.', expect.any(String)));
    expect(await screen.findByRole('button', { name: /generate ai suggestions/i })).toBeEnabled();
    expect(mocked.startTailoring).not.toHaveBeenCalled();
  });

  it('shows ready inputs, usage and the three-step output preview before generation', async () => {
    mocked.getTailoring.mockResolvedValue({ id: 'tailor-1', scanId: 'scan-1', status: 'not_started', suggestions: [], inputs: { resume: 'ready', jobDescription: 'ready' }, context: { fileName: 'resume.pdf' }, usage: { tailoring: 1 } });
    render(<TailoringReview scanId="scan-1" />);
    await screen.findByRole('button', { name: /generate ai suggestions/i });
    const summary = screen.getByRole('region', { name: /tailoring readiness/i });
    expect(summary).toHaveTextContent('Resume ready');
    expect(summary).toHaveTextContent('Job description ready');
    expect(summary).toHaveTextContent('2 of 3 remaining');
    expect(screen.getByRole('list', { name: /tailoring steps/i })).toHaveTextContent('Compare requirements');
    expect(screen.getByText(/original and proposed wording/i)).toBeInTheDocument();
  });

  it('shows the approved resume as the primary final-output preview and keeps comparison collapsed', async () => {
    mocked.getVersion.mockResolvedValue({
      id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1, usage: { exports: 0 },
      sourceText: 'ORIGINAL SOURCE ONLY', acceptedText: 'JANE DOE\nSUMMARY\nApproved product leader.\nEXPERIENCE\n• Shipped measurable outcomes.',
    });
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);

    const preview = await screen.findByRole('region', { name: 'Final resume preview' });
    expect(preview).toHaveAttribute('data-template', 'modern');
    expect(preview).toHaveTextContent('Modern Professional');
    expect(preview).toHaveTextContent('US Letter');
    expect(preview).toHaveTextContent('Approved product leader.');
    expect(preview).not.toHaveTextContent('ORIGINAL SOURCE ONLY');

    const comparison = screen.getByText('Original vs approved').closest('details');
    expect(comparison).not.toBeNull();
    expect(comparison).not.toHaveAttribute('open');

    fireEvent.click(screen.getByRole('button', { name: /change template/i }));
    const selector = screen.getByRole('region', { name: /template browser/i });
    fireEvent.click(within(selector).getByRole('button', { name: 'Technical' }));
    fireEvent.click(within(selector).getByText('Tech Compact'));
    await waitFor(() => expect(preview).toHaveAttribute('data-template', 'tech'));
    expect(preview).toHaveTextContent('Tech Compact');
  });

  it('switches between approved and original previews while keeping the read-only source non-exportable', async () => {
    mocked.getVersion.mockResolvedValue({
      id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1, usage: { exports: 0 },
      sourceText: 'ORIGINAL RESUME\nPROFESSIONAL SUMMARY\nOriginal wording.',
      acceptedText: 'APPROVED RESUME\nPROFESSIONAL SUMMARY\nApproved wording.',
    });
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);

    const versions = await screen.findByRole('radiogroup', { name: /version preview/i });
    const approved = within(versions).getByRole('radio', { name: /approved edits/i });
    const original = within(versions).getByRole('radio', { name: /original import/i });
    expect(approved).toBeChecked();
    expect(original).not.toBeChecked();
    expect(screen.getByRole('region', { name: 'Final resume preview' })).toHaveTextContent('Approved wording.');

    fireEvent.click(within(versions).getByText('Original import'));
    expect(original).toBeChecked();
    expect(screen.getByRole('region', { name: 'Final resume preview' })).toHaveTextContent('Original wording.');
    expect(screen.getByRole('region', { name: 'Final resume preview' })).toHaveTextContent('Preview only');
    expect(screen.getByText(/switch back to approved edits to export/i)).toBeInTheDocument();
    const disabledPdf = screen.getByRole('button', { name: 'Download PDF' });
    expect(disabledPdf).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download DOCX' })).toBeDisabled();
    fireEvent.click(disabledPdf);
    expect(mocked.createExport).not.toHaveBeenCalled();

    fireEvent.keyDown(versions, { key: 'ArrowUp' });
    expect(approved).toBeChecked();
    fireEvent.keyDown(versions, { key: 'ArrowLeft' });
    expect(original).toBeChecked();
    fireEvent.keyDown(versions, { key: 'ArrowRight' });
    expect(approved).toBeChecked();
    fireEvent.keyDown(versions, { key: 'ArrowDown' });
    expect(original).toBeChecked();
    fireEvent.keyDown(versions, { key: 'Home' });
    expect(approved).toBeChecked();
    fireEvent.keyDown(versions, { key: 'End' });
    expect(original).toBeChecked();
    fireEvent.keyDown(versions, { key: 'ArrowUp' });
    expect(approved).toBeChecked();
    expect(screen.getByRole('region', { name: 'Final resume preview' })).toHaveTextContent('Approved wording.');
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  });

  it('keeps export actions visible and filters templates instead of rendering all twelve at once', async () => {
    mocked.getVersion.mockResolvedValue({ id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1, usage: { exports: 0 }, sourceText: 'Original', acceptedText: 'Approved' });
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);

    const pdf = await screen.findByRole('button', { name: 'Download PDF' });
    const actionBar = pdf.closest('.resume-v5-export-bar');
    const comparison = document.querySelector('.resume-v5-compare');
    expect(actionBar).not.toBeNull();
    expect(actionBar!.compareDocumentPosition(comparison as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(actionBar).toHaveTextContent('Modern Professional');
    expect(actionBar).toHaveTextContent('0 / 5 exports used');
    expect(screen.queryByText('Classic Business')).not.toBeInTheDocument();

    const changeTemplate = screen.getByRole('button', { name: /change template/i });
    fireEvent.click(changeTemplate);
    const selector = screen.getByRole('region', { name: /template browser/i });
    await waitFor(() => expect(within(selector).getByRole('button', { name: 'Professional' })).toHaveFocus());
    expect(within(selector).getByText('Classic Business')).toBeInTheDocument();
    expect(within(selector).queryByText('Tech Compact')).not.toBeInTheDocument();
    fireEvent.click(within(selector).getByRole('button', { name: 'Technical' }));
    expect(within(selector).getByText('Tech Compact')).toBeInTheDocument();
    expect(within(selector).queryByText('Classic Business')).not.toBeInTheDocument();
    fireEvent.click(within(selector).getByText('Tech Compact'));
    expect(screen.queryByRole('region', { name: /template browser/i })).not.toBeInTheDocument();
    await waitFor(() => expect(changeTemplate).toHaveFocus());
    expect(actionBar).toHaveTextContent('Tech Compact');
  });

  it('shows real theme thumbnails, marks the applied template, and refreshes preview immediately', async () => {
    mocked.getVersion.mockResolvedValue({
      id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1, usage: { exports: 0 },
      sourceText: 'Original', acceptedText: 'ALEX CHEN\nSUMMARY\nProduct leader.\nEXPERIENCE\nLead | Northstar\n• Grew revenue 42%.',
    });
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);
    const preview = await screen.findByRole('region', { name: 'Final resume preview' });
    fireEvent.click(screen.getByRole('button', { name: /change template/i }));
    const selector = screen.getByRole('region', { name: /template browser/i });
    const modern = within(selector).getByRole('radio', { name: /modern professional/i }).closest('label')!;
    const classic = within(selector).getByRole('radio', { name: /classic business/i }).closest('label')!;
    expect(within(modern).getByLabelText('Modern Professional thumbnail')).toHaveAttribute('data-template-thumbnail', 'modern');
    expect(within(classic).getByLabelText('Classic Business thumbnail')).toHaveAttribute('data-template-thumbnail', 'classic');
    expect(modern).toHaveTextContent('Applied');
    expect(classic).not.toHaveTextContent('Applied');

    fireEvent.click(within(classic).getByRole('radio', { name: /classic business/i }));
    await waitFor(() => expect(preview).toHaveAttribute('data-template', 'classic'));
    expect(preview).toHaveTextContent('Classic Business');
  });

  it.each([
    ['quota_exhausted', 'Your export allowance is exhausted.', 'The export request was rejected.', false],
    ['network_error', 'The connection was interrupted.', 'Do not retry until status can be confirmed.', false],
  ] as const)('classifies %s export failures truthfully', async (code, message, expected, retryable) => {
    mocked.getVersion.mockResolvedValue({ id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1, usage: { exports: 0 }, sourceText: 'Original', acceptedText: 'Approved' });
    mocked.createExport.mockRejectedValue(new ApiError(message, code === 'quota_exhausted' ? 403 : 0, code));
    if (code === 'network_error') mocked.getExportStatus.mockRejectedValue(new ApiError('Status unavailable.', 503, 'export_status_unavailable'));
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(expected);
    expect(within(alert).queryByRole('button', { name: 'Retry PDF' }) !== null).toBe(retryable);
    if (code === 'network_error') expect(within(alert).getByRole('button', { name: 'Check PDF status' })).toBeEnabled();
  });

  it('shows export failures beside the persistent actions and confirms no use was deducted', async () => {
    mocked.getVersion.mockResolvedValue({ id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1, usage: { exports: 0 }, sourceText: 'Original', acceptedText: 'Approved' });
    mocked.createExport.mockRejectedValue(new ApiError('PDF rendering stopped before the file was saved.', 503, 'export_render_failed'));
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('PDF download failed');
    expect(alert).toHaveTextContent('No export use was deducted');
    expect(alert).toHaveTextContent('PDF rendering stopped before the file was saved.');
    expect(within(alert).getByRole('button', { name: /retry pdf/i })).toBeEnabled();
    expect(screen.queryByRole('link', { name: /open authorized download/i })).not.toBeInTheDocument();
  });

  it('automatically checks an interrupted export and shows its request ID, file, quota, and safe-retry state', async () => {
    mocked.getVersion.mockResolvedValue({ id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1, usage: { exports: 0 }, sourceText: 'Original', acceptedText: 'Approved' });
    mocked.createExport.mockRejectedValue(new ApiError('The private resume service could not complete this request.', 503, 'request_failed'));
    mocked.getExportStatus.mockResolvedValue({
      requestId: 'export-request-123', state: 'retryable', fileGenerated: false,
      quotaDeducted: false, retryAllowed: true, errorCode: 'export_worker_interrupted',
      message: 'The interrupted request can be retried safely.',
    });
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('export-request-123');
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(mocked.getExportStatus).toHaveBeenCalledWith('version-1', 'modern', 'pdf', 'export-request-123'));
    expect(alert).toHaveTextContent('Error category: export_worker_interrupted');
    expect(alert).toHaveTextContent('Request ID: export-request-123');
    expect(alert).toHaveTextContent('File: not generated');
    expect(alert).toHaveTextContent('Quota: not deducted');
    expect(alert).toHaveTextContent('Safe retry: allowed');
    expect(within(alert).getByRole('button', { name: 'Retry PDF' })).toBeEnabled();
  });

  it('keeps a successful format available when the other format fails and only retries the failed format', async () => {
    mocked.getVersion
      .mockResolvedValueOnce({ id: 'version-1', scanId: 'scan-1', status: 'version_ready', acceptedCount: 1, usage: { exports: 0 }, sourceText: 'Original', acceptedText: 'Approved' })
      .mockResolvedValueOnce({ id: 'version-1', scanId: 'scan-1', status: 'exported', acceptedCount: 1, usage: { exports: 1 }, sourceText: 'Original', acceptedText: 'Approved' });
    mocked.createExport
      .mockResolvedValueOnce({ id: 'export-docx', status: 'ready', url: 'https://aicareertest.work/v1/resume/exports/export-docx/download', expiresAt: '2026-07-24T00:00:00Z' })
      .mockRejectedValueOnce(new ApiError('PDF rendering stopped before the file was saved.', 503, 'export_render_failed'));
    render(<VersionExportView scanId="scan-1" versionId="version-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Download DOCX' }));
    const readyLink = await screen.findByRole('link', { name: /open authorized download/i });
    expect(readyLink).toHaveAttribute('href', expect.stringContaining('export-docx'));
    expect(screen.getByLabelText('DOCX export result')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Export actions')).toHaveTextContent('1 / 5 exports used'));

    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('button', { name: 'Retry PDF' })).toBeEnabled();
    expect(screen.getByLabelText('DOCX export result')).toContainElement(readyLink);
    expect(screen.queryByRole('button', { name: 'Retry DOCX' })).not.toBeInTheDocument();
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
