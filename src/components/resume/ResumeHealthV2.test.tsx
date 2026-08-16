import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { ResumeScanView } from './ResumeScanView';

const push = vi.fn();
const mocks = vi.hoisted(() => ({
  getScan: vi.fn(), getResumeHealth: vi.fn(), createResumeHealth: vi.fn(), enhanceResumeHealth: vi.fn(), getTailoring: vi.fn(), getEvidenceMap: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/resume-api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/resume-api')>();
  return { ...original, resumeApi: { ...original.resumeApi, ...mocks } };
});

const noJdHealth = {
  id: 'health_scan_1', scanId: 'scan_1', status: 'ready' as const, aiStatus: 'not_requested' as const,
  rulesVersion: 'resume-health-v2.1', hasJobDescription: false,
  targetContext: { status: 'NOT_AVAILABLE_NO_JD' as const, message: 'No job description was provided. Role-specific coverage is unavailable; no target-match claims were generated.' },
  summary: { total: 1, high: 0, medium: 1, low: 0 },
  snapshot: {
    sections: ['Summary', 'Experience', 'Education', 'Skills'],
    metrics: { wordCount: 146, bulletCount: 4, quantifiedStatementCount: 2, datedEntryCount: 2 },
    highlights: ['Increased activation by 24% across 3 onboarding journeys.', 'Built analytics dashboards used by 12 finance teams.'],
    strengths: [{ code: 'quantified_impact', title: 'Quantified impact is visible', detail: 'Specific results make the contribution easier to understand.', evidence: ['Increased activation by 24% across 3 onboarding journeys.'] }],
  },
  findings: [{ id: 'finding_1', category: 'duplication' as const, severity: 'medium' as const, code: 'exact_duplicate_statement', title: 'Repeated statement', detail: 'The same statement appears more than once.', evidence: ['Built reporting.', 'Built reporting.'], source: 'deterministic' as const }],
};

describe('Resume Health V2 scan sidecar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getScan.mockResolvedValue({ id: 'scan_1', status: 'no_jd_result', fileName: 'resume.pdf', jobDescriptionStatus: 'NOT_AVAILABLE_NO_JD', issues: [], evidence: [], usage: {} });
    mocks.getResumeHealth.mockRejectedValue(new ApiError('Not ready', 404, 'resume_health_not_ready'));
    mocks.createResumeHealth.mockResolvedValue(noJdHealth);
    mocks.enhanceResumeHealth.mockResolvedValue({ ...noJdHealth, status: 'partial', aiStatus: 'unavailable' });
    mocks.getTailoring.mockRejectedValue(new ApiError('Not found', 404, 'not_found'));
    mocks.getEvidenceMap.mockResolvedValue([]);
  });
  afterEach(cleanup);

  it('shows concrete parsed resume content without a JD and does not call AI automatically', async () => {
    render(<ResumeScanView scanId="scan_1" />);
    expect(await screen.findByRole('heading', { name: 'Your parsed resume and evidence-backed review' })).toBeTruthy();
    expect(await screen.findByText('No target job description')).toBeTruthy();
    expect(screen.getByText(/Role-specific coverage is unavailable/)).toBeTruthy();
    expect(screen.getByText('Resume successfully read')).toBeTruthy();
    expect(screen.getByText('146')).toBeTruthy();
    expect(screen.getByText('Summary')).toBeTruthy();
    expect(screen.getAllByText('Increased activation by 24% across 3 onboarding journeys.').length).toBeGreaterThan(0);
    expect(screen.getByText('Quantified impact is visible')).toBeTruthy();
    expect(screen.getByText('Detailed AI resume review')).toBeTruthy();
    expect(screen.getByText(/Only selected non-contact resume excerpts/)).toBeTruthy();
    expect(screen.getByText('Repeated statement')).toBeTruthy();
    expect(screen.getByText(/does not change your ATS result, usage, JD, tailoring, versions, or exports/)).toBeTruthy();
    await waitFor(() => expect(mocks.createResumeHealth).toHaveBeenCalledTimes(1));
    expect(mocks.enhanceResumeHealth).not.toHaveBeenCalled();
  });

  it('replaces the meaningless no-JD Evidence Map counters with one target-role action', async () => {
    mocks.getResumeHealth.mockResolvedValue(noJdHealth);
    render(<ResumeScanView scanId="scan_1" />);

    expect(await screen.findByText('Job matching starts after you add a target role')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add a job description to tailor/i })).toBeTruthy();
    expect(screen.queryByText('Job match Evidence Map')).toBeNull();
    expect(screen.queryByText('Supported', { selector: 'summary *' })).toBeNull();
    expect(screen.queryByText('Missing evidence', { selector: 'summary *' })).toBeNull();
  });

  it('does not call the create endpoint again when a persisted result exists', async () => {
    mocks.getResumeHealth.mockResolvedValue(noJdHealth);
    render(<ResumeScanView scanId="scan_1" />);
    expect(await screen.findByText('Repeated statement')).toBeTruthy();
    expect(mocks.createResumeHealth).not.toHaveBeenCalled();
  });

  it('calls AI only after explicit consent and degrades without blocking ATS', async () => {
    mocks.getResumeHealth.mockResolvedValue(noJdHealth);
    render(<ResumeScanView scanId="scan_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Analyze my resume in detail' }));
    expect(await screen.findByText('Deterministic review complete')).toBeTruthy();
    expect(screen.getByText(/ATS result is unaffected/)).toBeTruthy();
    expect(mocks.enhanceResumeHealth).toHaveBeenCalledTimes(1);
  });
});
