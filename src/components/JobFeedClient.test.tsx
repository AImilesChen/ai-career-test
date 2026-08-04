import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobFeedClient } from './JobFeedClient';

const attribution = { label: 'Powered by Adzuna', url: 'https://www.adzuna.com/' };
const recommendation = {
  careerTitle: 'Product Manager',
  matchScore: 88,
  signals: [
    { key: 'interests', label: 'Interests', score: 91 },
    { key: 'values', label: 'Work values', score: 86 },
    { key: 'skills', label: 'Skills', score: 82 },
  ],
};

describe('JobFeedClient provider states', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows a recoverable service message for provider authentication failure without exposing diagnostics', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'unavailable', reason: 'provider_auth_failed', jobs: [], attribution }), { status: 200 }));
    render(<JobFeedClient assessmentId="assessment-1" />);
    expect(await screen.findByRole('heading', { name: 'Job listings need service attention' })).toBeInTheDocument();
    expect(screen.getByText(/try again later or contact support/i)).toBeInTheDocument();
    expect(screen.queryByText(/401|credential|secret/i)).not.toBeInTheDocument();
  });

  it('labels a bounded stale-cache result while still showing the real listing', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      status: 'available', stale: true, cached: true,
      jobs: [{ id: 'job-1', title: 'Product Designer', company: 'Acme', location: 'Remote', description: 'Build products.', url: 'https://example.com/job', createdAt: null }],
      attribution,
    }), { status: 200 }));
    render(<JobFeedClient assessmentId="assessment-1" />);
    expect(await screen.findByRole('heading', { name: 'Product Designer' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/recent verified listings/i);
    expect(screen.getByText('Recent verified results')).toBeInTheDocument();
    expect(screen.queryByText('Live provider results')).not.toBeInTheDocument();
  });

  it('turns an empty feed into useful next actions without inventing listings', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({
      status: 'empty', jobs: [], attribution,
    }), { status: 200 }));

    render(<JobFeedClient assessmentId="assessment-1" />);

    const emptyState = await screen.findByRole('status', { name: 'No matching listings today' });
    expect(within(emptyState).getByText(/strengthen your resume while you wait/i)).toBeInTheDocument();
    const nextSteps = within(emptyState).getByRole('group', { name: 'Job search next steps' });
    expect(within(nextSteps).getByRole('link', { name: 'Review career matches' })).toHaveAttribute('href', '/results/assessment-1');
    expect(within(nextSteps).getByRole('link', { name: 'Check your resume' })).toHaveAttribute('href', '/ats-resume-checker');

    within(nextSteps).getByRole('button', { name: 'Check again' }).click();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('status', { name: 'No matching listings today' })).toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });

  it('ignores an older assessment response that resolves after the current request', async () => {
    let resolveOlder: ((response: Response) => void) | undefined;
    const older = new Promise<Response>((resolve) => { resolveOlder = resolve; });
    const current = new Response(JSON.stringify({
      status: 'available',
      jobs: [{ id: 'new-job', title: 'Current assessment role', company: 'Current Co', location: 'Remote', description: 'Current result.', url: 'https://www.adzuna.com/details/new', createdAt: null }],
      attribution,
    }), { status: 200 });
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => older).mockResolvedValueOnce(current);

    const view = render(<JobFeedClient assessmentId="assessment-old" />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    view.rerender(<JobFeedClient assessmentId="assessment-current" />);
    expect(await screen.findByRole('heading', { name: 'Current assessment role' })).toBeInTheDocument();

    resolveOlder?.(new Response(JSON.stringify({
      status: 'available',
      jobs: [{ id: 'old-job', title: 'Outdated assessment role', company: 'Old Co', location: 'Remote', description: 'Old result.', url: 'https://www.adzuna.com/details/old', createdAt: null }],
      attribution,
    }), { status: 200 }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Outdated assessment role' })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Current assessment role' })).toBeInTheDocument();
  });

  it('provides bounded pagination, posted dates, refresh, and clear provider destinations for live listings', async () => {
    const pageOneJobs = Array.from({ length: 10 }, (_, index) => ({
      id: `job-${index + 1}`,
      title: index === 0 ? 'Product Designer' : `Role ${index + 1}`,
      company: 'Acme',
      location: 'Remote',
      description: 'Build useful products with a cross-functional team.',
      url: `https://www.adzuna.com/details/${index + 1}`,
      createdAt: '2026-08-02T12:00:00Z',
    }));
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'available', jobs: pageOneJobs, hasNextPage: true, attribution, recommendation }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: 'available',
        jobs: [{ ...pageOneJobs[0], id: 'job-11', title: 'Senior Product Designer' }],
        attribution,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: 'available',
        jobs: [{ ...pageOneJobs[0], id: 'job-11', title: 'Senior Product Designer' }],
        attribution,
      }), { status: 200 }));

    render(<JobFeedClient assessmentId="assessment-1" />);

    expect(await screen.findByRole('heading', { name: '10 verified listings' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/v1/job-feed?assessmentId=assessment-1&page=1');
    expect(screen.getAllByText('Posted Aug 2, 2026')).toHaveLength(10);
    expect(screen.getByText('Jobs matched to your assessment results')).toBeInTheDocument();
    expect(screen.getByText('10 live listings from Adzuna')).toBeInTheDocument();
    expect(screen.queryByText(/availability and accuracy remain the provider/i)).not.toBeInTheDocument();

    const detailsTrigger = screen.getByRole('button', { name: 'View details for Product Designer' });
    fireEvent.click(detailsTrigger);
    const details = screen.getByRole('region', { name: 'Product Designer details' });
    expect(details).toHaveFocus();
    expect(within(details).getByRole('heading', { name: 'Product Designer' })).toBeInTheDocument();
    expect(within(details).getByText('Build useful products with a cross-functional team.')).toBeInTheDocument();
    const recommendationPanel = within(details).getByRole('group', { name: 'Why this job was recommended' });
    expect(within(recommendationPanel).getByRole('heading', { name: 'Why this job was recommended' })).toBeInTheDocument();
    expect(recommendationPanel).toHaveTextContent(/returned for your primary career direction, product manager/i);
    expect(within(recommendationPanel).getByText('88%')).toBeInTheDocument();
    expect(within(recommendationPanel).getByText('Interests')).toBeInTheDocument();
    expect(within(recommendationPanel).getByText('91')).toBeInTheDocument();
    expect(within(recommendationPanel).getByText('Work values')).toBeInTheDocument();
    expect(within(recommendationPanel).getByText(/not an employer screening score or hiring prediction/i)).toBeInTheDocument();
    expect(within(details).getByRole('heading', { name: 'Before you apply' })).toBeInTheDocument();
    expect(within(details).getByText(/confirm the full responsibilities, requirements, location, and compensation/i)).toBeInTheDocument();
    expect(within(details).getByText(/job data provided by adzuna/i)).toBeInTheDocument();
    expect(within(details).getByRole('link', { name: 'Apply on Adzuna' })).toMatchObject({
      target: '_blank',
      rel: expect.stringContaining('noopener'),
    });
    fireEvent.click(within(details).getByRole('button', { name: 'Close job details' }));
    expect(screen.queryByRole('region', { name: 'Product Designer details' })).not.toBeInTheDocument();
    expect(detailsTrigger).toHaveFocus();

    const pagination = screen.getByRole('navigation', { name: 'Job Feed pages' });
    expect(within(pagination).getByRole('button', { name: 'Previous page' })).toBeDisabled();
    fireEvent.click(within(pagination).getByRole('button', { name: 'Next page' }));

    expect(await screen.findByRole('heading', { name: '1 verified listing' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/v1/job-feed?assessmentId=assessment-1&page=2');
    const pageTwoPagination = screen.getByRole('navigation', { name: 'Job Feed pages' });
    expect(within(pageTwoPagination).getByText('Page 2 of up to 3')).toBeInTheDocument();
    expect(within(pageTwoPagination).getByRole('button', { name: 'Previous page' })).toBeEnabled();
    expect(within(pageTwoPagination).getByRole('button', { name: 'Next page' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh current page' }));
    await waitFor(() => expect(fetchMock).toHaveBeenNthCalledWith(3, '/v1/job-feed?assessmentId=assessment-1&page=2'));
  });
});
