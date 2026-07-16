import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { ResultView } from './ResultView';

const { getAssessment, getReportEntitlement } = vi.hoisted(() => ({
  getAssessment: vi.fn(),
  getReportEntitlement: vi.fn(),
}));
vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();
  return { ...original, api: { ...original.api, getAssessment, getReportEntitlement } };
});

const result = {
  id: 'result-1',
  strongest: 'skills',
  totals: { interests: 70, personality: 65, values: 80, skills: 90 },
  matches: ['Product Manager'],
  scoring: { careerMatches: [{ title: 'Product Manager', matchScore: 88 }] },
  algorithmVersion: 'v1',
  dataVersion: 'v1',
  createdAt: '2026-07-16T00:00:00Z',
  status: 'complete',
};

describe('ResultView paid delivery state', () => {
  beforeEach(() => {
    getAssessment.mockResolvedValue(result);
    getReportEntitlement.mockResolvedValue({ entitled: false });
  });

  it('does not show paid generation controls on an unpaid free result', async () => {
    render(<ResultView id="result-1" />);
    await screen.findByRole('heading', { name: 'AI-ready skills' });
    expect(screen.getByRole('link', { name: 'View report options' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate my entitled report' })).not.toBeInTheDocument();
  });

  it('shows delivery controls when the backend confirms an entitlement without requiring a checkout URL parameter', async () => {
    getReportEntitlement.mockResolvedValueOnce({ entitled: true, plan: 'report' });
    render(<ResultView id="result-1" />);
    await screen.findByRole('heading', { name: 'AI-ready skills' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generate my entitled report' })).toBeInTheDocument());
  });

  it('explains a missing result without exposing a raw API error', async () => {
    getAssessment.mockRejectedValueOnce(new ApiError('assessment_not_found', 404, 'assessment_not_found'));
    render(<ResultView id="not-real" />);
    expect(await screen.findByRole('heading', { name: 'This result link is not valid' })).toBeInTheDocument();
    expect(screen.getByText('The assessment may have been removed, or the link may be incomplete.')).toBeInTheDocument();
    expect(screen.queryByText('assessment_not_found')).not.toBeInTheDocument();
  });
});
