import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CheckoutPreview } from './CheckoutPreview';

describe('CheckoutPreview return state', () => {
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
