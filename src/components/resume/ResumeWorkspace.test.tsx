import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '@/lib/api';
import { ResumeWorkspace } from './ResumeWorkspace';

vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, getSession: vi.fn(), getAddonEligibility: vi.fn(), createCheckout: vi.fn() } };
});

const mockedApi = vi.mocked(api);

describe('resume workspace access states', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.getAddonEligibility.mockResolvedValue({ eligible: false });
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

  it('keeps a ready paid report recoverable from My Reports with a direct delivery link', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'order-1', assessmentId: 'assessment-1', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByText('Ready')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View report' })).toHaveAttribute('href', '/results/assessment-1#full-report');
    await waitFor(() => expect(mockedApi.getAddonEligibility).toHaveBeenCalledWith('assessment-1', 'order-1'));
    expect(screen.queryByRole('button', { name: 'Upgrade for $10' })).not.toBeInTheDocument();
  });

  it('offers an eligible report owner a durable $10 upgrade action from My Reports', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    mockedApi.getAddonEligibility.mockResolvedValue({ eligible: true, expiresAt: '2026-08-31T00:00:00Z' });
    mockedApi.createCheckout.mockRejectedValueOnce(new ApiError('Checkout is temporarily unavailable.', 502, 'checkout_failed'));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'order-eligible', assessmentId: 'assessment-eligible', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    const upgrade = await screen.findByRole('button', { name: 'Upgrade for $10' });
    expect(screen.getByText(/pay \$10 more within 30 days/i)).toBeInTheDocument();
    expect(screen.getByText(/resume, cover letter, interview, negotiation, and ATS tools/i)).toBeInTheDocument();
    fireEvent.click(upgrade);
    expect(await screen.findByRole('alert')).toHaveTextContent('Checkout is temporarily unavailable.');
    mockedApi.createCheckout.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade for $10' }));
    await waitFor(() => expect(mockedApi.createCheckout).toHaveBeenCalledTimes(2));
    const calls = mockedApi.createCheckout.mock.calls as unknown as string[][];
    expect(calls[0].slice(0, 3)).toEqual(['report_to_resume_addon', 'assessment-eligible', 'order-eligible']);
    expect(calls[0][3]).toBe('addon-checkout:order-eligible');
    expect(calls[1][3]).toBe(calls[0][3]);
  });

  it('does not describe an unpaid checkout as report generation', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'order-pending', assessmentId: 'assessment-pending', plan: 'report', status: 'checkout_pending', entitlement: 'pending', reportStatus: null, fulfilledAt: null, createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findAllByText('Payment pending')).toHaveLength(2);
    expect(screen.getByText(/payment is not yet fulfilled/i)).toBeInTheDocument();
    expect(screen.queryByText('Generating')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /report/i })).not.toBeInTheDocument();
  });

  it('uses the configured support email for a non-retryable failed report', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'order-failed', assessmentId: 'assessment-failed', plan: 'report', status: 'failed', entitlement: 'pending', reportStatus: 'failed_final', fulfilledAt: null, createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByRole('link', { name: 'Contact support' })).toHaveAttribute('href', 'mailto:support@aicareertest.work');
  });

  it('keeps refunded or revoked purchases out of My Reports', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [
      {
        orderId: 'order-ready', assessmentId: 'assessment-ready', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z',
      },
      {
        orderId: 'order-refunded', assessmentId: 'assessment-refunded', plan: 'report', status: 'refunded', entitlement: 'pending', reportStatus: 'failed', fulfilledAt: null, createdAt: '2026-08-01T00:00:00Z',
      },
      {
        orderId: 'order-revoked', assessmentId: 'assessment-revoked', plan: 'report', status: 'fulfilled', entitlement: 'revoked', reportStatus: 'ready', fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z',
      },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByRole('link', { name: 'View report' })).toHaveAttribute('href', '/results/assessment-ready#full-report');
    expect(screen.getAllByRole('heading', { name: 'Career report' })).toHaveLength(1);
    expect(screen.queryByText('Refunded')).not.toBeInTheDocument();
    expect(screen.queryByText(/assessment-refunded/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/assessment-revoked/i)).not.toBeInTheDocument();
  });
});
