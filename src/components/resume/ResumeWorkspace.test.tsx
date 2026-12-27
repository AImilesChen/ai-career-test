import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from '@/lib/api';
import { ResumeWorkspace } from './ResumeWorkspace';

const { navigation } = vi.hoisted(() => ({ navigation: { search: '' } }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(navigation.search) }));

vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, getSession: vi.fn(), getWorkspaceAccess: vi.fn(), getAddonEligibility: vi.fn(), createCheckout: vi.fn() } };
});

const mockedApi = vi.mocked(api);

describe('resume workspace access states', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigation.search = '';
    mockedApi.getAddonEligibility.mockResolvedValue({ eligible: false });
    mockedApi.getWorkspaceAccess.mockResolvedValue({
      access: 'locked', product: null, sourceOrderId: null, upgradeOrderId: null, assessmentId: null, activatedAt: null, expiresAt: null, reasonCode: 'ENTITLEMENT_REQUIRED',
      capabilities: { resumeBuilder: { state: 'locked' }, coverLetterBuilder: { state: 'locked' }, interviewPractice: { state: 'locked' }, textMockInterview: { state: 'locked' }, negotiationPlanner: { state: 'locked' }, careerGrowth: { state: 'locked' }, careerCoach: { state: 'locked', used: 0, limit: 5 }, jobFeed: { state: 'locked' }, fullReport: { state: 'locked' } },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [] }), { status: 200, headers: { 'content-type': 'application/json' } })));
  });

  it('renders the entitlement summary and tool actions from the dedicated server capability contract', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    mockedApi.getWorkspaceAccess.mockResolvedValue({
      access: 'active', product: 'resume_direction_pack', sourceOrderId: 'report-1', upgradeOrderId: 'addon-1', assessmentId: 'assessment-1',
      activatedAt: '2026-08-01T00:00:00.000Z', expiresAt: '2026-10-30T00:00:00.000Z', reasonCode: 'ACTIVE',
      capabilities: {
        resumeBuilder: { state: 'available' }, coverLetterBuilder: { state: 'needs_prerequisite', prerequisite: 'Create and save a resume version first' },
        interviewPractice: { state: 'empty' }, textMockInterview: { state: 'available' }, negotiationPlanner: { state: 'empty' },
        careerGrowth: { state: 'available' }, careerCoach: { state: 'quota_exhausted', used: 5, limit: 5 }, jobFeed: { state: 'available' }, fullReport: { state: 'available' },
      },
    });
    render(<ResumeWorkspace />);
    await screen.findByRole('heading', { name: 'Welcome back, Owner' });
    fireEvent.click(screen.getByRole('tab', { name: 'Career Toolkit' }));
    expect(screen.getByRole('heading', { name: 'Your verified access' })).toBeInTheDocument();
    expect(screen.getByText(/valid until oct 30, 2026/i)).toBeInTheDocument();
    const toolkit = screen.getByRole('tabpanel', { name: 'Career Toolkit' });
    expect(within(toolkit).getAllByText('Ready to use')).toHaveLength(1);
    expect(within(toolkit).getAllByText('Ready — no saved items yet')).toHaveLength(2);
    expect(within(toolkit).getAllByText('Free resource')).toHaveLength(2);
    expect(within(toolkit).getByRole('link',{name:'Open Resume Builder'})).toHaveAttribute('href','/workspace/resumes');
    expect(within(toolkit).getByText('Setup needed')).toBeInTheDocument();
    const coverCard = screen.getByRole('heading', { name: 'Cover Letter Builder' }).closest('article');
    expect(coverCard).not.toHaveTextContent('Resume required');
    expect(coverCard).toHaveTextContent('Create and save a resume version first');
    expect(within(coverCard as HTMLElement).getByRole('link', { name: 'Create resume first' })).toHaveAttribute('href', '/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(screen.getByText('5/5 sessions used')).toBeInTheDocument();
    expect(within(toolkit).getByText(/12 ATS-friendly layouts built from seven core templates/i)).toBeInTheDocument();
  });

  it('uses direct Google OAuth recovery when the verified session is anonymous', async () => {
    mockedApi.getSession.mockResolvedValue({ user: null });
    render(<ResumeWorkspace />);
    const links = await screen.findAllByRole('link', { name: 'Sign in with Google' });
    expect(links[0]).toHaveAttribute('href', '/v1/auth/google/start?return_to=%2Fworkspace');
    expect(screen.getByText(/anonymous scans remain accessible only through their scan-owner key/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Career Toolkit' }));
    const templatesCard = screen.getByRole('heading', { name: 'Resume Templates' }).closest('article');
    expect(templatesCard).toHaveTextContent('Free resource');
    expect(within(templatesCard as HTMLElement).getByRole('link', { name: 'Open Resume Templates' })).toHaveAttribute('href', '/resume-templates');
  });

  it('preserves the Cover Letter job prerequisite route across Google OAuth', async () => {
    navigation.search = 'tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew';
    mockedApi.getSession.mockResolvedValue({ user: null });
    render(<ResumeWorkspace />);
    const links = await screen.findAllByRole('link', { name: 'Sign in with Google' });
    expect(links[0]).toHaveAttribute('href', '/v1/auth/google/start?return_to=%2Fworkspace%3Ftab%3Djobs%26returnTo%3D%252Fworkspace%252Fcover-letters%252Fnew');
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
    expect(screen.getByText('Requires active report')).toBeInTheDocument();
    expect(screen.getByText('Requires eligible access')).toBeInTheDocument();
    expect(screen.queryByText(/unlimited/i)).not.toBeInTheDocument();
  });

  it('shows the active Resume Direction Pack state instead of a generic empty tools page', async () => {
    mockedApi.getSession.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' },
      access: { resumeDirectionPack: 'active' },
    });
    render(<ResumeWorkspace />);

    await screen.findByRole('heading', { name: 'Welcome back, Owner' });
    expect(screen.getByRole('heading', { name: 'Your Resume Direction Pack is active' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open Resume Direction' }));
    expect(screen.getByText('Resume Direction Pack active')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your private resume tools are ready' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open resume tools' })).toHaveAttribute('href', '/ats-resume-checker');
  });

  it('shows a clear activation state and route when paid access still needs activation', async () => {
    mockedApi.getSession.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' },
      access: { resumeDirectionPack: 'activation_required' },
    });
    render(<ResumeWorkspace />);

    await screen.findByRole('heading', { name: 'Welcome back, Owner' });
    expect(screen.getByRole('heading', { name: 'Finish activating your included access' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue activation' })).toHaveAttribute('href', '/growth');
    fireEvent.click(screen.getByRole('tab', { name: 'Resume Direction' }));
    expect(screen.getByText('Activation required')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Activate your included Career Growth plan' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Activate included access' })).toHaveAttribute('href', '/growth');
    expect(screen.queryByRole('link', { name: 'Open resume tools' })).not.toBeInTheDocument();
  });

  it('shows a useful locked state instead of opening an unavailable Resume Direction page', async () => {
    mockedApi.getSession.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' },
      access: { resumeDirectionPack: 'required' },
    });
    render(<ResumeWorkspace />);

    await screen.findByRole('heading', { name: 'Welcome back, Owner' });
    fireEvent.click(screen.getByRole('tab', { name: 'Resume Direction' }));
    expect(screen.getByText('Resume Direction Pack required')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Unlock private resume tools' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review one-time access' })).toHaveAttribute('href', '/pricing');
    expect(screen.queryByRole('link', { name: 'Open resume tools' })).not.toBeInTheDocument();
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

  it('uses one status model for a resume-only owner across Growth, Coach, and Job Feed', async () => {
    mockedApi.getWorkspaceAccess.mockResolvedValue({
      access: 'active', product: 'resume_direction_pack', sourceOrderId: 'resume-1', upgradeOrderId: null, assessmentId: 'assessment-resume',
      reasonCode: 'ACTIVE', activatedAt: '2026-08-01T00:00:00Z', expiresAt: '2026-10-30T00:00:00Z',
      capabilities: { careerGrowth: { state: 'in_progress' } },
    });
    mockedApi.getSession.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' },
      access: { resumeDirectionPack: 'active' },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'resume-1', assessmentId: 'assessment-resume', plan: 'resume', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    await screen.findByRole('heading', { name: 'Welcome back, Owner' });
    expect(screen.getAllByText('Available')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'View report' })).toHaveAttribute('href', '/results/assessment-resume#full-report');
    fireEvent.click(screen.getByRole('tab', { name: 'Career Growth' }));
    expect(screen.getByRole('link', { name: 'Open Career Growth' })).toHaveAttribute('href', '/growth');
    fireEvent.click(screen.getByRole('tab', { name: 'Career Coach' }));
    expect(screen.getByRole('link', { name: 'Open Coach' })).toHaveAttribute('href', '/coach?assessmentId=assessment-resume');
    fireEvent.click(screen.getByRole('tab', { name: 'Job Feed' }));
    expect(screen.getByRole('link', { name: 'Open Job Feed' })).toHaveAttribute('href', '/job-feed?assessmentId=assessment-resume');
  });

  it('uses the activation-required state consistently in Resume Direction and Career Growth', async () => {
    mockedApi.getWorkspaceAccess.mockResolvedValue({
      access: 'activation_required', product: 'resume_direction_pack', sourceOrderId: 'report-1', upgradeOrderId: 'addon-1', assessmentId: 'assessment-addon',
      reasonCode: 'ACTIVATION_REQUIRED', activatedAt: null, expiresAt: null,
      capabilities: { careerGrowth: { state: 'needs_prerequisite' } },
    });
    mockedApi.getSession.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' },
      access: { resumeDirectionPack: 'activation_required' },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'addon-1', assessmentId: 'assessment-addon', plan: 'report_to_resume_addon', status: 'fulfilled', entitlement: 'active', reportStatus: null, fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    await screen.findByRole('heading', { name: 'Welcome back, Owner' });
    fireEvent.click(screen.getByRole('tab', { name: 'Career Growth' }));
    expect(screen.getByText('Activation required')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Activate Career Growth' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue activation' })).toHaveAttribute('href', '/growth');
    expect(screen.queryByRole('link', { name: 'Open Career Growth' })).not.toBeInTheDocument();
  });

  it('keeps a ready paid report recoverable from My Reports with a direct delivery link', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'order-1', assessmentId: 'assessment-1', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByText('Ready')).toBeInTheDocument();
    expect(screen.getAllByText('Available')).toHaveLength(2);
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

  it('shows a minimal two-transaction purchase record without Stripe or sensitive payment details', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [
      { orderId: 'report-order-private', assessmentId: 'assessment-1', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', amount: 999, currency: 'usd', originalOrderId: null, fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z' },
      { orderId: 'addon-order-private', assessmentId: 'assessment-1', plan: 'report_to_resume_addon', status: 'fulfilled', entitlement: 'active', reportStatus: null, amount: 1000, currency: 'usd', originalOrderId: 'report-order-private', fulfilledAt: '2026-08-02T00:00:00Z', createdAt: '2026-08-02T00:00:00Z' },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByText('View purchase details')).toBeInTheDocument();
    expect(screen.getByText('Full Career Report')).toBeInTheDocument();
    expect(screen.getByText('$9.99 · Paid')).toBeInTheDocument();
    expect(screen.getByText('Resume Direction Pack upgrade')).toBeInTheDocument();
    expect(screen.getByText('$10.00 · Paid')).toBeInTheDocument();
    expect(screen.getByText('Resume Direction Pack · Active')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
    expect(screen.getByText(/paid in two transactions/i)).toBeInTheDocument();
    expect(screen.getByText('Aug 1, 2026')).toBeInTheDocument();
    expect(screen.getByText(/report-o…rivate/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Refund Policy' })).toHaveAttribute('href', '/refund-policy');
    const refundRequest = screen.getByRole('link', { name: 'Request refund review' });
    expect(refundRequest).toHaveAttribute('href', expect.stringContaining('mailto:support@aicareertest.work?subject='));
    expect(decodeURIComponent(refundRequest.getAttribute('href') || '')).toContain('report-order-private');
    expect(decodeURIComponent(refundRequest.getAttribute('href') || '')).toContain('owner@example.com');
    expect(screen.queryByText(/stripe|test payment|paymentintent|checkout session/i)).not.toBeInTheDocument();
    expect(screen.queryByText('report-order-private')).not.toBeInTheDocument();
    expect(screen.queryByText('addon-order-private')).not.toBeInTheDocument();
  });

  it('shows an add-on refund and falls back to the active report total and access', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [
      { orderId: 'report-order', assessmentId: 'assessment-1', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', amount: 999, currency: 'usd', originalOrderId: null, fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z' },
      { orderId: 'addon-order', assessmentId: 'assessment-1', plan: 'report_to_resume_addon', status: 'refunded', entitlement: 'revoked', reportStatus: null, amount: 1000, currency: 'usd', originalOrderId: 'report-order', fulfilledAt: '2026-08-02T00:00:00Z', createdAt: '2026-08-02T00:00:00Z' },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByText('$10.00 · Refunded')).toBeInTheDocument();
    expect(screen.getByText('Full Career Report · Active')).toBeInTheDocument();
    expect(screen.getByText('$9.99')).toBeInTheDocument();
    expect(screen.queryByText(/paid in two transactions/i)).not.toBeInTheDocument();
  });

  it('does not attach an unrelated add-on order to another report purchase', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [
      { orderId: 'report-order', assessmentId: 'assessment-1', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', amount: 999, currency: 'usd', originalOrderId: null, fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z' },
      { orderId: 'unrelated-addon', assessmentId: 'assessment-2', plan: 'report_to_resume_addon', status: 'fulfilled', entitlement: 'active', reportStatus: null, amount: 1000, currency: 'usd', originalOrderId: 'different-report', fulfilledAt: '2026-08-02T00:00:00Z', createdAt: '2026-08-02T00:00:00Z' },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByText('View purchase details')).toBeInTheDocument();
    expect(screen.getByText('$9.99 · Paid')).toBeInTheDocument();
    expect(screen.queryByText('Resume Direction Pack upgrade')).not.toBeInTheDocument();
    expect(screen.queryByText('$19.99')).not.toBeInTheDocument();
  });

  it('labels a paid report as paid while delivery is still generating', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'report-paid', assessmentId: 'assessment-1', plan: 'report', status: 'paid', entitlement: 'active', reportStatus: 'queued', amount: 999, currency: 'usd', originalOrderId: null, fulfilledAt: null, createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByText('$9.99 · Paid')).toBeInTheDocument();
    expect(screen.getByText('Full Career Report · Active')).toBeInTheDocument();
    expect(screen.getByText('Generating')).toBeInTheDocument();
  });

  it('shows the latest matching add-on transaction instead of an older refund', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [
      { orderId: 'report-order', assessmentId: 'assessment-1', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', amount: 999, currency: 'usd', originalOrderId: null, fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z' },
      { orderId: 'addon-refunded', assessmentId: 'assessment-1', plan: 'report_to_resume_addon', status: 'refunded', entitlement: 'revoked', reportStatus: null, amount: 1000, currency: 'usd', originalOrderId: 'report-order', fulfilledAt: '2026-08-02T00:00:00Z', createdAt: '2026-08-02T00:00:00Z' },
      { orderId: 'addon-pending', assessmentId: 'assessment-1', plan: 'report_to_resume_addon', status: 'checkout_pending', entitlement: 'pending', reportStatus: null, amount: 1000, currency: 'usd', originalOrderId: 'report-order', fulfilledAt: null, createdAt: '2026-08-03T00:00:00Z' },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByText('$10.00 · Pending')).toBeInTheDocument();
    expect(screen.queryByText('$10.00 · Refunded')).not.toBeInTheDocument();
    expect(screen.getByText('Full Career Report · Active')).toBeInTheDocument();
    expect(screen.getByText('$9.99')).toBeInTheDocument();
  });

  it('shows a failed add-on as failed without claiming upgraded access', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [
      { orderId: 'report-order', assessmentId: 'assessment-1', plan: 'report', status: 'fulfilled', entitlement: 'active', reportStatus: 'ready', amount: 999, currency: 'usd', originalOrderId: null, fulfilledAt: '2026-08-01T00:00:00Z', createdAt: '2026-08-01T00:00:00Z' },
      { orderId: 'addon-failed', assessmentId: 'assessment-1', plan: 'report_to_resume_addon', status: 'failed', entitlement: 'revoked', reportStatus: null, amount: 1000, currency: 'usd', originalOrderId: 'report-order', fulfilledAt: null, createdAt: '2026-08-03T00:00:00Z' },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findByText('$10.00 · Failed')).toBeInTheDocument();
    expect(screen.getByText('Full Career Report · Active')).toBeInTheDocument();
    expect(screen.queryByText('Resume Direction Pack · Active')).not.toBeInTheDocument();
  });

  it('does not describe an unpaid checkout as report generation', async () => {
    mockedApi.getSession.mockResolvedValue({ user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ resources: [{
      orderId: 'order-pending', assessmentId: 'assessment-pending', plan: 'report', status: 'checkout_pending', entitlement: 'pending', reportStatus: null, amount: 999, currency: 'usd', originalOrderId: null, fulfilledAt: null, createdAt: '2026-08-01T00:00:00Z',
    }] }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<ResumeWorkspace />);

    expect(await screen.findAllByText('Payment pending')).toHaveLength(2);
    expect(screen.getByText(/payment is not yet fulfilled/i)).toBeInTheDocument();
    expect(screen.getByText('$9.99 · Pending')).toBeInTheDocument();
    expect(screen.getByText('Not active · Payment pending')).toBeInTheDocument();
    expect(screen.getByText('$0.00')).toBeInTheDocument();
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
