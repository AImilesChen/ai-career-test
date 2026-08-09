import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SavedJobsClient } from './SavedJobsClient';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

describe('SavedJobsClient P2 empty state', () => {
  beforeEach(() => mockFetch.mockReset());

  it('explains the empty state and gives one precise next step', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ items: [] }) });

    render(<SavedJobsClient />);

    const empty = await screen.findByRole('status', { name: 'No saved jobs yet' });
    expect(within(empty).getByText(/compare roles, track each application, and reopen job-specific tools/i)).toBeInTheDocument();
    expect(within(empty).getByRole('link', { name: 'Browse Job Feed' })).toHaveAttribute('href', '/job-feed');
  });
});
