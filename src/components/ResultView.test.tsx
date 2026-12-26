import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { api, ApiError, type AssessmentResult } from '@/lib/api';
import { score } from '@/lib/questions';
import { score as legacyScore } from '@/lib/legacy-questions';
import { ResultView } from './ResultView';
import { resultsModel } from './results/model';
import { createSummary } from './results/summary';
vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      getAssessment: vi.fn(),
      getReportDownload: vi.fn(),
      createReportJob: vi.fn(),
      getReportJob: vi.fn(),
    },
  };
});
const mock = vi.mocked(api);
const input = Object.fromEntries(
  [
    2, 4, 1, 2, 2, 4, 2, 3, 4, 4, 4, 4, 5, 4, 4, 2, 5, 5, 5, 4, 4, 2, 2, 2, 4, 2, 3, 5, 2, 2, 1, 4, 5, 3, 4,
    5, 4, 5, 3, 4,
  ].map((v, i) => [i + 1, v]),
);
function record(
  scoring = score(input),
  reportAccess: AssessmentResult['reportAccess'] = { access: 'free', processing: false },
): AssessmentResult {
  return {
    id: 'saved-1',
    createdAt: '2026-08-01',
    status: 'complete',
    scoring,
    reportAccess,
    matches: scoring.matches,
    strongest: scoring.strongest,
    totals: scoring.totals,
    algorithmVersion: scoring.algorithmVersion,
    dataVersion: scoring.dataVersion,
  };
}
async function show(data = record(), plan?: 'report' | 'resume') {
  mock.getAssessment.mockResolvedValue(data);
  const dom = render(<ResultView id={data.id} plan={plan} />);
  const section = await screen.findByTestId('free-career-matches');
  return { section, dom };
}
beforeEach(() => vi.resetAllMocks());
describe('personal results', () => {
  it('renders all saved roles before the optional offer without creating any report job', async () => {
    const data = record(),
      { section } = await show(data);
    const delivery = screen.getByTestId('full-report');
    expect(section.compareDocumentPosition(delivery) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('The Pattern Finder')).toBeVisible();
    for (const role of data.scoring.careerMatches) {
      fireEvent.click(within(section).getByText(role.title, { selector: 'button.matchRole strong' }));
      expect(within(section).getByRole('heading', { name: role.title })).toBeVisible();
      expect(section.querySelector('.fitScore')).toHaveTextContent(role.matchScore + '/100');
      fireEvent.click(screen.getByRole('tab', { name: 'Daily work' }));
      expect(screen.getByRole('tabpanel').textContent!.length).toBeGreaterThan(80);
    }
    expect(within(delivery).getByRole('link', { name: /Get my full report/ })).toHaveAttribute(
      'href',
      '/checkout?plan=report&assessment_id=saved-1',
    );
    expect(screen.getByText('View sample report')).toHaveAttribute('href', '/report/sample');
    expect(mock.createReportJob).not.toHaveBeenCalled();
  });
  it('keeps the public tools, protected features and report options discoverable', async () => {
    await show();
    const path = screen.getByTestId('career-path');
    for (const href of [
      '/careers',
      '/ats-resume-checker',
      '/workspace/resumes/new',
      '/growth',
      '/resume-templates',
      '/interview-prep',
      '/workspace?tab=tools#career-toolkit',
    ])
      expect(path.querySelector('a[href="' + href + '"]')).toBeTruthy();
    expect(within(path).getByText(/Sign in · Resume Direction Pack/)).toBeInTheDocument();
    expect(screen.getByText('View report options')).toHaveAttribute('href', '/pricing?assessment_id=saved-1');
  });
  it('never ranks, prints match scores or presents favorites for flat responses', async () => {
    const s = score(Object.fromEntries(Object.keys(input).map((k) => [k, 3])));
    const data = record(s),
      { section } = await show(data);
    expect(section).toHaveTextContent('unranked');
    expect(section.querySelectorAll('.matchRole')).toHaveLength(5);
    expect(section.querySelector('.fitScore')).toBeNull();
    expect(resultsModel(data).roles.every((r) => r.score === null && !r.metrics.length)).toBe(true);
    expect(section.textContent).not.toMatch(/strongest|closest|% fit|\/100|undefined/i);
    expect(screen.getByTestId('full-report')).not.toHaveTextContent('apart');
  });
  it('preserves legacy score units and ordering and includes the original dimensions', async () => {
    const data = record(legacyScore(input)),
      { section } = await show(data);
    const first = data.scoring.careerMatches[0];
    expect(section.querySelector('.fitScore')).toHaveTextContent(first.matchScore + '%');
    expect(section).toHaveTextContent('Values');
    expect(section).toHaveTextContent('AI leverage');
    expect(resultsModel(data).roles.map((m) => m.title)).toEqual(data.matches);
    expect(screen.getByText('Original assessment scores')).toBeInTheDocument();
    expect(section).not.toHaveTextContent('878');
  });
  it('supports titles-only results without synthesizing fit or missing dimensions', async () => {
    const data = {
      ...record(),
      matches: ['Data Analyst'],
      dataVersion: 'legacy-v0',
      scoring: {} as AssessmentResult['scoring'],
    };
    const { section } = await show(data);
    expect(section).toHaveTextContent('Data Analyst');
    expect(section.querySelector('.fitScore')).toBeNull();
    expect(screen.queryByText('Compare careers')).toBeNull();
    expect(screen.getByText('Your saved profile')).toBeVisible();
    expect(section).not.toHaveTextContent(/undefined|NaN|878|40 questions/);
  });
  it('uses local PDF bytes without a report job', async () => {
    const doc = await PDFDocument.load(await createSummary(resultsModel(record())));
    expect(doc.getPageCount()).toBe(1);
    expect(mock.createReportJob).not.toHaveBeenCalled();
  });
  it('preserves the selected pack and the option to stay free', async () => {
    await show(record(), 'resume');
    expect(screen.getByText('Review order')).toHaveAttribute(
      'href',
      '/checkout?plan=resume&assessment_id=saved-1',
    );
    expect(screen.getByText('Stay with free results')).toHaveAttribute('href', '/results/saved-1');
    expect(screen.queryByText(/Get my full report/)).toBeNull();
  });
  it.each(['report', 'resume'] as const)(
    'opens the saved PDF for %s without starting another job',
    async (access) => {
      mock.getReportDownload.mockResolvedValue({ url: 'https://example.invalid/secure', expiresAt: '2099' });
      await show(record(undefined, { access, processing: false, ready: true }), 'report');
      expect(await screen.findByTitle('Complete AI Career Test report')).toHaveAttribute(
        'src',
        'https://example.invalid/secure?view=inline',
      );
      expect(mock.getReportDownload).toHaveBeenCalledWith('saved-1', 'viewer');
      expect(mock.createReportJob).not.toHaveBeenCalled();
      expect(document.querySelector('[href^="/checkout"]')).toBeNull();
      expect(screen.queryByText(/upgrade eligibility/i)).toBeNull();
    },
  );
  it('continues verified delivery for a pending report only once', async () => {
    mock.createReportJob.mockResolvedValue({ id: 'j', status: 'generating', assessmentId: 'saved-1' });
    await show(record(undefined, { access: 'report', processing: false }));
    await waitFor(() => expect(mock.createReportJob).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Get my full report/)).toBeNull();
  });
  it.each([null, { access: 'free' as const, processing: true }])(
    'does not offer another checkout during uncertain access',
    async (access) => {
      await show(record(undefined, access), 'resume');
      expect(document.querySelector('[href^="/checkout"]')).toBeNull();
      expect(mock.createReportJob).not.toHaveBeenCalled();
      expect(screen.getByText('My Reports')).toBeInTheDocument();
    },
  );
  it('keeps retention expiry separate from new checkout', async () => {
    mock.createReportJob.mockRejectedValue(new ApiError('Expired', 410, 'report_retention_expired'));
    await show(record(undefined, { access: 'resume', processing: false }));
    expect(await screen.findByText(/retention period ended/i)).toBeVisible();
    expect(document.querySelector('[href^="/checkout"]')).toBeNull();
  });
  it('does not show stale results if the result ID changes', async () => {
    const { dom } = await show();
    mock.getAssessment.mockRejectedValue(new Error('Forbidden'));
    dom.rerender(<ResultView id="other" />);
    expect(screen.queryByText('The Pattern Finder')).toBeNull();
    expect(await screen.findByText('Your result is unavailable')).toBeInTheDocument();
  });
});
