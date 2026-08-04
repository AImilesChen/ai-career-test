import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobFeedClient } from './JobFeedClient';

const attribution = { label: 'Powered by Adzuna', url: 'https://www.adzuna.com/' };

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
      jobs: [{ id: 'job-1', title: 'Product Designer', company: 'Acme', location: 'Remote', description: 'Build products.', url: 'https://example.com/job' }],
      attribution,
    }), { status: 200 }));
    render(<JobFeedClient assessmentId="assessment-1" />);
    expect(await screen.findByRole('heading', { name: 'Product Designer' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/recent verified listings/i);
  });
});
