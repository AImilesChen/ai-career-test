import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { ResultView } from './ResultView';
import { SessionProvider } from './SessionProvider';

const anonymous = { user: null, access: { resumeDirectionPack: 'required' as const } };
const renderAnonymous = (view: React.ReactNode) => render(<SessionProvider initialSession={anonymous}>{view}</SessionProvider>);

vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, getAssessment: vi.fn() } };
});
vi.mock('@/components/PaidReportPanel', () => ({
  PaidReportPanel: ({ autoStart }: { autoStart?: boolean }) => (
    <div>Paid report options {autoStart ? 'starts automatically' : 'waits for manual start'}</div>
  ),
}));

const mockedApi = vi.mocked(api);

describe('ResultView Career Growth discovery', () => {
  it('displays five unranked examples without a match percentage when interests are unclear', async () => {
    const {score}=await import('@/lib/questions');
    const scoring=score(Object.fromEntries(Array.from({length:40},(_,i)=>[i+1,3])));
    mockedApi.getAssessment.mockResolvedValue({
      id:'limited',status:'complete',createdAt:'2026-07-27T00:00:00Z',
      totals:scoring.totals,strongest:scoring.strongest,matches:scoring.matches,
      dataVersion:scoring.dataVersion,algorithmVersion:scoring.algorithmVersion,scoring,
    });
    renderAnonymous(<ResultView id="limited" />);
    expect(await screen.findByText(/five examples below are unranked/i)).toBeInTheDocument();
    for (const title of scoring.matches) expect(screen.getByRole('heading',{name:title})).toBeInTheDocument();
    expect(screen.getByTestId('free-career-matches')).not.toHaveTextContent(/% fit|\/100 fit|undefined/);
    expect(screen.queryByText(/your strongest career signal/i)).not.toBeInTheDocument();
  });

  it('shows a Career Growth next-step card for a completed free assessment', async () => {
    mockedApi.getAssessment.mockResolvedValue({
      id: 'assessment-1',
      totals: { interests: 80, personality: 70, values: 60, skills: 50 },
      strongest: 'interests',
      matches: ['Data Analyst'],
      scoring: { careerMatches: [{ title: 'Data Analyst', matchScore: 88 }] },
      algorithmVersion: 'test', dataVersion: 'test', createdAt: '2026-07-27T00:00:00Z', status: 'complete',
    } as never);
    renderAnonymous(<ResultView id="assessment-1" />);
    expect(await screen.findByRole('heading', { name: 'Turn this direction into a practical plan' })).toBeInTheDocument();
    expect(screen.getByText(/30-day or 90-day action plan/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Career Growth' })).toHaveAttribute('href', '/growth');
    expect(screen.getAllByRole('link', { name: 'View report options' })[0]).toHaveAttribute('href', '/pricing?assessment_id=assessment-1');
  });

  it('shows the complete report-to-interview path with clear access states', async () => {
    mockedApi.getAssessment.mockResolvedValue({
      id: 'assessment-2',
      totals: { interests: 80, personality: 70, values: 60, skills: 50 },
      strongest: 'interests',
      matches: ['Data Analyst'],
      scoring: { careerMatches: [{ title: 'Data Analyst', matchScore: 88 }] },
      algorithmVersion: 'test', dataVersion: 'test', createdAt: '2026-07-27T00:00:00Z', status: 'complete',
    } as never);
    renderAnonymous(<ResultView id="assessment-2" />);

    const path = await screen.findByTestId('career-path');
    for (const step of ['Report', 'Plan', 'Resume', 'Interview']) {
      expect(within(path).getByRole('heading', { name: step })).toBeInTheDocument();
    }
    expect(within(path).getAllByText('Free').length).toBeGreaterThanOrEqual(2);
    expect(within(path).getAllByText('Sign in · Resume Direction Pack').length).toBeGreaterThanOrEqual(2);
    expect(within(path).queryByText('Sign in required')).not.toBeInTheDocument();
    expect(within(path).getByRole('link', { name: 'View report options' })).toHaveAttribute('href', '/pricing?assessment_id=assessment-2');
    expect(within(path).getByRole('link', { name: 'Open Career Growth' })).toHaveAttribute('href', '/growth');
    expect(within(path).getByRole('link', { name: 'Build my resume' })).toHaveAttribute('href', '/workspace/resumes/new');
    expect(within(path).getByRole('link', { name: 'Prepare for interviews' })).toHaveAttribute('href', '/interview-prep');
  });

  it('delivers the free result and career matches before the optional paid report', async () => {
    mockedApi.getAssessment.mockResolvedValue({
      id: 'assessment-3',
      totals: { interests: 80, personality: 70, values: 60, skills: 50 },
      strongest: 'interests',
      matches: ['Data Analyst'],
      scoring: {
        careerMatches: [{
          title: 'Data Analyst', matchScore: 88, interestFit: 91, personalityFit: 73,
          valuesFit: 76, skillsFit: 82, aiLeverageScore: 80, skillGaps: ['SQL'], aiLeverage: ['Research'],
        }],
      },
      algorithmVersion: 'test', dataVersion: 'test', createdAt: '2026-07-27T00:00:00Z', status: 'complete',
    } as never);
    const { container } = renderAnonymous(<ResultView id="assessment-3" />);

    expect(await screen.findByRole('heading', { name: 'Your free career results are ready' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your strongest career signal: Interests' })).toBeInTheDocument();
    expect(screen.getByText('Your clearest signal')).toBeInTheDocument();
    expect(screen.getByText(/Strong alignment with the interests behind this match/i)).toBeInTheDocument();
    expect(screen.getByText(/This is your free career snapshot/i)).toBeInTheDocument();

    const delivery = screen.getByTestId('full-report');
    expect(delivery).toHaveTextContent('Paid report options');
    expect(delivery).toHaveTextContent('starts automatically');
    const freeMatches = screen.getByTestId('free-career-matches');
    expect(freeMatches.compareDocumentPosition(delivery) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const freeBoundary = container.querySelector('.free-result-boundary');
    expect(freeBoundary).toBeInTheDocument();
    expect(freeBoundary!.compareDocumentPosition(delivery) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
