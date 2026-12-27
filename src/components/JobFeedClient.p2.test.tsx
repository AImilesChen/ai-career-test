import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobFeedClient } from './JobFeedClient';
import { SavedJobsClient } from './SavedJobsClient';
import { SessionProvider } from './SessionProvider';
import { ResumeUpload } from './resume/ResumeUpload';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const attribution = { label: 'Powered by Adzuna', url: 'https://www.adzuna.com/' };
const jobs = [
  { id: 'job-old', title: 'Onsite Analyst', company: 'Alpha', location: 'New York', description: 'Analyze data in office.', url: 'https://www.adzuna.com/details/old', createdAt: '2026-07-01T00:00:00Z' },
  { id: 'job-new', title: 'Remote Product Analyst', company: 'Beta', location: 'Remote', description: 'Build product insights remotely.', url: 'https://www.adzuna.com/details/new', createdAt: '2026-08-03T00:00:00Z' },
];

describe('Job Feed P2 workspace', () => {
  afterEach(() => vi.restoreAllMocks());

  it('filters and sorts visible provider jobs without inventing records', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'available', jobs, attribution }), { status: 200 }));
    render(<JobFeedClient assessmentId="assessment-1" />);
    expect(await screen.findByRole('heading', { name: '2 verified listings' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'New York' } });
    expect(screen.getByRole('heading', { name: 'Onsite Analyst' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Remote Product Analyst' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'all' } });
    fireEvent.click(screen.getByLabelText('Remote only'));
    expect(screen.getByRole('heading', { name: 'Remote Product Analyst' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Onsite Analyst' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Remote only'));
    fireEvent.change(screen.getByLabelText('Sort jobs'), { target: { value: 'oldest' } });
    const cards = screen.getAllByRole('article');
    expect(within(cards[0]).getByRole('heading', { name: 'Onsite Analyst' })).toBeInTheDocument();
  });

  it('persists Save and Not interested actions and exposes job-specific tool entry points', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (!init?.method) return new Response(JSON.stringify({ status: 'available', jobs, attribution }), { status: 200 });
      return new Response(JSON.stringify({ item: { id: 'saved-1', targetId: 'target-job-new', preference: 'saved' } }), { status: 200 });
    });
    render(<JobFeedClient assessmentId="assessment-1" />);
    await screen.findByRole('heading', { name: '2 verified listings' });
    fireEvent.click(screen.getByRole('button', { name: 'View details for Remote Product Analyst' }));
    const detail = screen.getByRole('region', { name: 'Remote Product Analyst details' });
    fireEvent.click(within(detail).getByRole('button', { name: 'Save job' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/v1/job-feed/actions', expect.objectContaining({ method: 'POST' })));
    expect(await within(detail).findByRole('status')).toHaveTextContent('Saved');
    expect(within(detail).getByRole('link', { name: 'Tailor resume for this job' })).toHaveAttribute('href', '/workspace/resumes/new?target=target-job-new');
    expect(within(detail).getByRole('link', { name: 'Practice interview for this job' })).toHaveAttribute('href', '/workspace/interview-practice/new?target=target-job-new');
    expect(within(detail).getByRole('link', { name: 'Run ATS check for this job' })).toHaveAttribute('href', '/ats-resume-checker?target=target-job-new');

    fireEvent.click(within(detail).getByRole('button', { name: 'Not interested' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Remote Product Analyst' })).not.toBeInTheDocument());
  });

  it('shows a Saved Jobs center with application-status tracking', async () => {
    const savedItem = { id: 'saved-1', targetId: 'target-1', title: 'Product Analyst', company: 'Beta', location: 'Remote', providerUrl: 'https://www.adzuna.com/details/1', postedAt: '2026-08-03T00:00:00Z', applicationStatus: 'saved' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => new Response(JSON.stringify(init?.method === 'PATCH'
      ? { item: { ...savedItem, applicationStatus: 'interviewing' } }
      : { items: [savedItem] }), { status: 200 }));
    render(<SavedJobsClient />);
    expect(await screen.findByRole('heading', { name: 'Product Analyst' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Application status for Product Analyst'), { target: { value: 'interviewing' } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/v1/job-feed/saved/saved-1', expect.objectContaining({ method: 'PATCH' })));
    expect(within(screen.getByRole('article')).getByText('Interviewing', { selector: '.status-chip' })).toBeInTheDocument();
  });
  it('prefills the ATS job description from the owned saved target', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => String(url).includes('/workspace/resume') ? Response.json({paid:false,free:true,scans:[]}) : new Response(JSON.stringify({ items: [{ targetId: 'target-1', description: 'Build product insights from verified evidence.' }] }), { status: 200 }));
    render(<SessionProvider initialSession={{user:{id:'target-owner',email:'owner@example.invalid'}}}><ResumeUpload targetId="target-1" /></SessionProvider>);
    expect(await screen.findByDisplayValue('Build product insights from verified evidence.')).toBeInTheDocument();
  });
});
