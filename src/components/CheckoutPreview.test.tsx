import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { CheckoutPreview } from './CheckoutPreview';

describe('CheckoutPreview return state', () => {
  afterEach(() => vi.restoreAllMocks());
  it('shows the frozen tax-inclusive one-time prices', () => {
    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" />);
    expect(screen.getAllByText('$9.99').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$19.99').length).toBeGreaterThan(0);
    expect(screen.getByText(/One-time purchase\. No automatic renewal\./i)).toBeInTheDocument();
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

  it('explains exactly what the eligible $10 upgrade adds', async () => {
    vi.spyOn(api, 'getOrderByCheckoutSession').mockResolvedValue({
      id: 'order-report-1',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'report',
      assessmentId: 'ast-test-123',
    });
    vi.spyOn(api, 'getAddonEligibility').mockResolvedValue({ eligible: true });

    render(<CheckoutPreview initial="report" assessmentId="ast-test-123" checkoutSessionId="cs-test-1" />);

    expect(await screen.findAllByText('Upgrade to Resume Direction Pack — $10')).toHaveLength(2);
    expect(screen.getByText(/total across both purchases stays \$19\.99/i)).toBeInTheDocument();
    expect(screen.getByText(/1 role\/JD slot, 3 tailoring uses, 3 re-scans, and 5 ATS exports/i)).toBeInTheDocument();
    expect(screen.getByText(/does not add another report or another Career Coach quota/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upgrade to Resume Direction Pack — $10' })).toBeInTheDocument();
  });

  it('sends a fulfilled Resume Direction Pack buyer to activate the included plan instead of claiming a report', async () => {
    vi.spyOn(api, 'getOrderByCheckoutSession').mockResolvedValue({
      id: 'order-resume-1',
      status: 'fulfilled',
      entitlement: 'active',
      plan: 'resume',
      assessmentId: 'ast-test-123',
    });

    render(<CheckoutPreview initial="resume" assessmentId="ast-test-123" checkoutSessionId="cs-test-2" />);

    expect(await screen.findByText(/Resume Direction Pack is active/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Activate your 90-day plan/i })).toHaveAttribute('href', '/growth');
    expect(screen.queryByRole('link', { name: /Open your report/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Your report is available/i)).not.toBeInTheDocument();
  });
});
