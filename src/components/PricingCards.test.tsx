import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PricingCards } from './PricingCards';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

describe('PricingCards', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    push.mockClear();
  });

  it('shows the frozen free and one-time paid options', () => {
    render(<PricingCards />);

    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('Full Career Report')).toBeInTheDocument();
    expect(screen.getByText('Resume Direction Pack')).toBeInTheDocument();
    expect(screen.getByText('$0.00')).toBeInTheDocument();
    expect(screen.getByText('$9.99')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
    expect(screen.getByText('No subscription. No automatic renewal.')).toBeInTheDocument();
    expect(screen.getAllByText('Tax included · one-time purchase')).toHaveLength(2);
  });

  it('starts the free test only after the explicit CTA is used', () => {
    render(<PricingCards />);

    fireEvent.click(screen.getByRole('radio', { name: /free/i }));
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Start free career test' }));
    expect(push).toHaveBeenCalledWith('/test');
  });

  it('preserves the assessment id through paid pricing and requires a test when it is missing', () => {
    const { unmount } = render(<PricingCards assessmentId="asmt_123" />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with selected option' }));
    expect(push).toHaveBeenCalledWith('/checkout?plan=report&assessment_id=asmt_123');

    unmount();
    push.mockClear();
    render(<PricingCards />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with selected option' }));
    expect(push).toHaveBeenCalledWith('/test?plan=report');
  });
});
