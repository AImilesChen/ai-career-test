import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CheckoutPreview } from './CheckoutPreview';

describe('CheckoutPreview return state', () => {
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
});
