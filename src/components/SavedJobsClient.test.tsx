import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SavedJobsClient } from './SavedJobsClient';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

describe('SavedJobsClient P2 empty state', () => {
  beforeEach(() => mockFetch.mockReset());

  it('returns visitors to saved jobs after signing in', async () => {
    mockFetch.mockResolvedValueOnce({ok:false, status:401});
    render(<SavedJobsClient/>);
    expect(await screen.findByRole('link', {name:'Sign in to continue'})).toHaveAttribute('href','/v1/auth/google/start?return_to=%2Fworkspace%2Fsaved-jobs');
  });

  it('explains the empty state and gives one precise next step', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ items: [] }) });

    render(<SavedJobsClient />);

    const empty = await screen.findByRole('status', { name: 'No saved jobs yet' });
    expect(within(empty).getByText(/compare roles, track each application, and reopen job-specific tools/i)).toBeInTheDocument();
    expect(within(empty).getByRole('link', { name: 'Browse Job Feed' })).toHaveAttribute('href', '/job-feed');
  });
});
