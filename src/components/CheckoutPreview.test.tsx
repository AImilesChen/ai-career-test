import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import { CheckoutPreview } from './CheckoutPreview';

vi.mock('@/components/PaidReportPanel', () => ({
  PaidReportPanel: ({ assessmentId, autoStart }: { assessmentId: string; autoStart?: boolean }) => (
    <div data-testid="paid-report-delivery">Delivery {assessmentId} {autoStart ? 'starts automatically' : ''}</div>
  ),
}));

describe('CheckoutPreview return state', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  it('shows the frozen tax-inclusive one-time prices', () => {
    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" />);
    expect(screen.getAllByText('$9.99').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$19.99').length).toBeGreaterThan(0);
    expect(screen.getByText(/One-time purchase\. No automatic renewal\./i)).toBeInTheDocument();
    expect(screen.getByText(/once the report is generated and available online, the digital service is considered delivered/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Refund Policy' })).toHaveAttribute('href', '/refund-policy');
    expect(screen.getByText('Stripe secure checkout')).toBeInTheDocument();
    expect(screen.queryByText(/Stripe Test secure checkout/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/test checkout session/i)).not.toBeInTheDocument();
  });

  it('never trusts a success query without a backend checkout-session lookup', async () => {
    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" returnStatus="success" />);
    expect(await screen.findByText(/No paid state is assumed/i)).toBeInTheDocument();
    expect(screen.queryByText(/Verified order status:/i)).not.toBeInTheDocument();
  });

  it('treats cancellation as no entitlement', () => {
    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" returnStatus="cancel" />);
    expect(screen.getByText(/No entitlement was created by this page/i)).toBeInTheDocument();
  });

  it('offers Google sign-in with the exact assessment and plan preserved when checkout requires authentication', async () => {
    vi.spyOn(api, 'createCheckout').mockRejectedValue(new ApiError('Sign in required.', 401, 'sign_in_required'));
    render(<CheckoutPreview initial="resume" assessmentId="ast/test 123" />);

    fireEvent.click(screen.getByRole('button', { name: 'Continue to secure checkout' }));

    expect(await screen.findByRole('link', { name: 'Sign in with Google to continue' })).toHaveAttribute(
      'href',
      '/v1/auth/google/start?return_to=%2Fcheckout%3Fplan%3Dresume%26assessment_id%3Dast%252Ftest%2B123',
    );
    expect(screen.queryByRole('button', { name: /secure checkout/i })).not.toBeInTheDocument();
  });

  it('explains exactly what the eligible $10 upgrade adds', async () => {
    vi.spyOn(api, 'getOrderByCheckoutSession').mockResolvedValue({
      id: 'order-report-1',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'report',
      assessmentId: 'ast-test-123',
    });
    vi.spyOn(api, 'getAddonEligibility').mockResolvedValue({ eligible: true });
    const createCheckout = vi.spyOn(api, 'createCheckout').mockImplementation(() => new Promise(() => {}));

    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" checkoutSessionId="cs-test-1" />);

    expect(await screen.findAllByText('Upgrade to Resume Direction Pack — $10')).toHaveLength(2);
    expect(screen.getByText(/total across both purchases stays \$19\.99/i)).toBeInTheDocument();
    expect(screen.getByText(/1 role\/JD slot, 3 tailoring uses, 3 re-scans, and 5 ATS exports/i)).toBeInTheDocument();
    expect(screen.getByText(/does not add another report or another Career Coach quota/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade to Resume Direction Pack — $10' }));
    await waitFor(() => expect(createCheckout).toHaveBeenCalledWith(
      'report_to_resume_addon',
      'ast-test-123',
      'order-report-1',
      'addon-checkout:order-report-1',
    ));
  });

  it('delivers the inherited report and included 90-day plan to a fulfilled Resume Direction Pack buyer', async () => {
    vi.spyOn(api, 'getOrderByCheckoutSession').mockResolvedValue({
      id: 'order-resume-1',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'resume',
      assessmentId: 'ast-test-123',
    });

    render(<CheckoutPreview initial="resume" assessmentId="ast-test-123" checkoutSessionId="cs-test-2" />);

    expect(await screen.findByRole('heading', { name: /Resume Direction Pack and Full Career Report are ready/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Activate included 90-day plan/i })).toHaveAttribute('href', '/growth');
    expect(screen.getByRole('link', { name: /View my full report/i })).toHaveAttribute('href', '/results/ast-test-123#full-report');
  });

  it('turns a fulfilled $10 add-on return into an unambiguous upgrade receipt', async () => {
    vi.spyOn(api, 'getOrderByCheckoutSession').mockResolvedValue({
      id: 'order-addon-1',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'report_to_resume_addon',
      assessmentId: 'ast-test-123',
      growth: { state: 'ready_to_activate', allowanceDays: 90 },
    });

    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" checkoutSessionId="cs-addon-1" returnStatus="success" />);

    expect(await screen.findByRole('heading', { name: 'Your Resume Direction Pack is active' })).toBeInTheDocument();
    expect(screen.getByText('Upgrade complete · Access active')).toBeInTheDocument();
    expect(screen.getByText('Paid today')).toBeInTheDocument();
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('Current package total')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
    expect(screen.getByText(/Included with your Resume Direction Pack\. No additional payment required\./i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Activate included 90-day plan' })).toHaveAttribute('href', '/growth');
    expect(screen.getByRole('link', { name: 'Build my resume' })).toHaveAttribute('href', '/workspace/resumes/new');
    expect(screen.getByRole('link', { name: 'View my report' })).toHaveAttribute('href', '/results/ast-test-123#full-report');
    expect(screen.queryByRole('radiogroup', { name: 'Report option' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refresh verified order status' })).not.toBeInTheDocument();
    expect(screen.queryByText('Review your purchase option')).not.toBeInTheDocument();
  });

  it('shows the upgraded 90-day plan expiry and opens the existing plan without another activation', async () => {
    vi.spyOn(api, 'getOrderByCheckoutSession').mockResolvedValue({
      id: 'order-addon-active',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'report_to_resume_addon',
      assessmentId: 'ast-test-123',
      growth: { state: 'active', allowanceDays: 90, expiresLocalDate: '2026-10-30', planId: 'growth-plan-1' },
    });

    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" checkoutSessionId="cs-addon-active" returnStatus="success" />);

    expect(await screen.findByText('Active until Oct 30, 2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open my plan' })).toHaveAttribute('href', '/growth/plans/growth-plan-1');
    expect(screen.queryByRole('link', { name: /Activate included 90-day plan/i })).not.toBeInTheDocument();
  });

  it('does not replace the purchase screen when an add-on session is verified outside a success return', async () => {
    vi.spyOn(api, 'getOrderByCheckoutSession').mockResolvedValue({
      id: 'order-addon-2',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'report_to_resume_addon',
      assessmentId: 'ast-test-123',
    });

    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" checkoutSessionId="cs-addon-2" />);

    expect(await screen.findByText(/Resume Direction Pack is active/i)).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Report option' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your Resume Direction Pack is active' })).not.toBeInTheDocument();
  });

  it('automatically refreshes a verified processing order until the report is fulfilled', async () => {
    vi.useFakeTimers();
    vi.spyOn(api, 'getOrderByCheckoutSession')
      .mockResolvedValueOnce({ id: 'order-poll', status: 'paid', entitlement: 'pending', plan: 'report', assessmentId: 'assessment-poll' })
      .mockResolvedValueOnce({ id: 'order-poll', status: 'paid', entitlement: 'pending', plan: 'report', assessmentId: 'assessment-poll' })
      .mockResolvedValueOnce({ id: 'order-poll', status: 'fulfilled', entitlement: 'active', plan: 'report', assessmentId: 'assessment-poll' });
    vi.spyOn(api, 'getAddonEligibility').mockResolvedValue({ eligible: false });
    vi.spyOn(api, 'getAssessment').mockResolvedValue({
      id: 'assessment-poll', totals: { interests: 80, personality: 70, values: 60, skills: 50 }, strongest: 'interests', matches: ['Data Analyst'], scoring: { careerMatches: [{ title: 'Data Analyst', matchScore: 88 }] }, algorithmVersion: 'test', dataVersion: 'test', createdAt: '2026-08-01T00:00:00Z', status: 'complete',
    } as never);

    render(<CheckoutPreview initial="report" assessmentId="assessment-poll" checkoutSessionId="cs-poll" returnStatus="success" />);
    await act(async () => {});
    expect(screen.getByText(/Report fulfillment is still processing/i)).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(screen.getByText(/Report fulfillment is still processing/i)).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(screen.getByRole('heading', { name: 'Your Full Career Report is ready' })).toBeInTheDocument();
    expect(api.getOrderByCheckoutSession).toHaveBeenCalledTimes(3);
  });

  it('keeps polling when Stripe redirects before the webhook-created order is visible', async () => {
    vi.useFakeTimers();
    vi.spyOn(api, 'getOrderByCheckoutSession')
      .mockRejectedValueOnce(new ApiError('Order not found.', 404, 'order_not_found'))
      .mockResolvedValueOnce({ id: 'order-eventual', status: 'fulfilled', entitlement: 'active', plan: 'report', assessmentId: 'assessment-eventual' });
    vi.spyOn(api, 'getAddonEligibility').mockResolvedValue({ eligible: false });
    vi.spyOn(api, 'getAssessment').mockResolvedValue(null as never);

    render(<CheckoutPreview initial="report" assessmentId="assessment-eventual" checkoutSessionId="cs-eventual" returnStatus="success" />);
    await act(async () => {});
    expect(screen.getByText(/Waiting for secure webhook confirmation/i)).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(screen.getByRole('heading', { name: 'Your Full Career Report is ready' })).toBeInTheDocument();
    expect(api.getOrderByCheckoutSession).toHaveBeenCalledTimes(2);
  });

  it('stops webhook-race polling after a bounded verification window', async () => {
    vi.useFakeTimers();
    vi.spyOn(api, 'getOrderByCheckoutSession').mockRejectedValue(new ApiError('Order not found.', 404, 'order_not_found'));

    render(<CheckoutPreview initial="report" assessmentId="assessment-missing" checkoutSessionId="cs-missing" returnStatus="success" />);
    await act(async () => {});
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });

    expect(api.getOrderByCheckoutSession).toHaveBeenCalledTimes(25);
    expect(screen.getByText(/Secure confirmation is taking longer than expected/i)).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(api.getOrderByCheckoutSession).toHaveBeenCalledTimes(25);
    expect(screen.getByRole('button', { name: 'Refresh verified order status' })).toBeEnabled();
  });

  it('ignores an older checkout response after the session reference changes', async () => {
    let resolveOld!: (value: never) => void;
    const oldResponse = new Promise<never>((resolve) => { resolveOld = resolve; });
    vi.spyOn(api, 'getOrderByCheckoutSession').mockImplementation((sessionId) => sessionId === 'cs-old'
      ? oldResponse
      : Promise.resolve({ id: 'order-new', status: 'fulfilled', entitlement: 'active', plan: 'report', assessmentId: 'assessment-new' }));
    vi.spyOn(api, 'getAddonEligibility').mockResolvedValue({ eligible: false });
    vi.spyOn(api, 'getAssessment').mockResolvedValue(null as never);

    const { rerender } = render(<CheckoutPreview initial="report" assessmentId="assessment-old" checkoutSessionId="cs-old" returnStatus="success" />);
    rerender(<CheckoutPreview initial="report" assessmentId="assessment-new" checkoutSessionId="cs-new" returnStatus="success" />);
    expect(await screen.findByRole('link', { name: 'View my full report' })).toHaveAttribute('href', '/results/assessment-new#full-report');

    await act(async () => resolveOld({ id: 'order-old', status: 'fulfilled', entitlement: 'active', plan: 'report', assessmentId: 'assessment-old' } as never));
    expect(screen.getByRole('link', { name: 'View my full report' })).toHaveAttribute('href', '/results/assessment-new#full-report');
  });

  it('turns a fulfilled report return into a clear delivery screen with preview and recovery paths', async () => {
    vi.spyOn(api, 'getOrderByCheckoutSession').mockResolvedValue({
      id: 'order-report-2',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'report',
      assessmentId: 'assessment-2',
    });
    vi.spyOn(api, 'getAddonEligibility').mockResolvedValue({ eligible: false });
    vi.spyOn(api, 'getAssessment').mockResolvedValue({
      id: 'assessment-2',
      totals: { interests: 82, personality: 71, values: 64, skills: 58 },
      strongest: 'interests',
      matches: ['Data Analyst', 'Product Analyst'],
      scoring: { careerMatches: [{ title: 'Data Analyst', matchScore: 91 }, { title: 'Product Analyst', matchScore: 86 }] },
      algorithmVersion: 'test', dataVersion: 'test', createdAt: '2026-08-01T00:00:00Z', status: 'complete',
    } as never);

    render(<CheckoutPreview initial="report" assessmentId="assessment-2" checkoutSessionId="cs-test-3" returnStatus="success" />);

    expect(await screen.findByRole('heading', { name: 'Your Full Career Report is ready' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View my full report' })).toHaveAttribute('href', '/results/assessment-2#full-report');
    expect(screen.getByRole('link', { name: 'Find it later in My Reports' })).toHaveAttribute('href', '/workspace?tab=reports');
    expect(screen.getByText('Need help with this purchase?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review the Refund Policy' })).toHaveAttribute('href', '/refund-policy');
    expect(screen.getByRole('link', { name: 'Contact Support' })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:support@aicareertest.work?subject='),
    );
    expect(screen.getByText('Data Analyst')).toBeInTheDocument();
    expect(screen.getByTestId('paid-report-delivery')).toHaveTextContent('starts automatically');
    expect(screen.queryByRole('radiogroup', { name: 'Report option' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refresh verified order status' })).not.toBeInTheDocument();
  });
});
