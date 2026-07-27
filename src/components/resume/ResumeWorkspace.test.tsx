import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '@/lib/api';
import { ResumeWorkspace } from './ResumeWorkspace';

vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return { ...actual, api: { getSession: vi.fn() } };
});

const mockedApi = vi.mocked(api);

describe('resume workspace access states', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [] }), { status: 200, headers: { 'content-type': 'application/json' } })));
  });

  it('uses direct Google OAuth recovery when the verified session is anonymous', async () => {
    mockedApi.getSession.mockResolvedValue({ user: null });
    render(<ResumeWorkspace />);
    const links = await screen.findAllByRole('link', { name: 'Sign in with Google' });
    expect(links[0]).toHaveAttribute('href', '/v1/auth/google/start?return_to=%2Fworkspace');
    expect(screen.getByText(/anonymous scans remain accessible only through their scan-owner key/i)).toBeInTheDocument();
  });

  it('does not show a signed-in workspace when session verification expires', async () => {
    mockedApi.getSession.mockRejectedValue(new ApiError('Your session expired.', 401, 'session_expired'));
    render(<ResumeWorkspace />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Your session expired.');
    expect(screen.queryByText(/Welcome back/)).not.toBeInTheDocument();
  });

  it('names only backend-verified finite access for a signed-in user', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    render(<ResumeWorkspace />);
    expect(await screen.findByRole('heading', { name: 'Welcome back, Owner' })).toBeInTheDocument();
    expect(screen.getAllByText(/verified entitlement/i)).toHaveLength(2);
    expect(screen.queryByText(/unlimited/i)).not.toBeInTheDocument();
  });

  it('keeps Career Growth discoverable without an active paid entitlement', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    render(<ResumeWorkspace />);
    await screen.findByRole('heading', { name: 'Welcome back, Owner' });
    fireEvent.click(screen.getByRole('tab', { name: 'Career Growth' }));
    expect(screen.getByRole('heading', { name: 'Turn your career direction into an action plan' })).toBeInTheDocument();
    expect(screen.getByText(/30-day or 90-day private plan/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Preview Career Growth' })).toHaveAttribute('href', '/growth');
    expect(screen.getByRole('link', { name: 'Start a free assessment' })).toHaveAttribute('href', '/test');
  });
});
