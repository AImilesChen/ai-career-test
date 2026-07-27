import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { ResultView } from './ResultView';

vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, getAssessment: vi.fn() } };
});
vi.mock('@/components/PaidReportPanel', () => ({ PaidReportPanel: () => <div>Paid report options</div> }));

const mockedApi = vi.mocked(api);

describe('ResultView Career Growth discovery', () => {
  it('shows a Career Growth next-step card for a completed free assessment', async () => {
    mockedApi.getAssessment.mockResolvedValue({
      id: 'assessment-1',
      totals: { interests: 80, personality: 70, values: 60, skills: 50 },
      strongest: 'interests',
      matches: ['Data Analyst'],
      scoring: { careerMatches: [{ title: 'Data Analyst', matchScore: 88 }] },
      algorithmVersion: 'test', dataVersion: 'test', createdAt: '2026-07-27T00:00:00Z', status: 'complete',
    } as never);
    render(<ResultView id="assessment-1" />);
    expect(await screen.findByRole('heading', { name: 'Turn this direction into a practical plan' })).toBeInTheDocument();
    expect(screen.getByText(/30-day or 90-day private action plan/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See Career Growth' })).toHaveAttribute('href', '/growth');
    expect(screen.getByRole('link', { name: 'View access options' })).toHaveAttribute('href', '/pricing?assessment_id=assessment-1');
  });
});
