import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PricingCards } from './PricingCards';

describe('PricingCards', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the frozen free and one-time paid options', () => {
    render(<PricingCards />);

    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('Full Career Report')).toBeInTheDocument();
    expect(screen.getByText('Resume Direction Pack')).toBeInTheDocument();
    expect(screen.getByText('$0')).toBeInTheDocument();
    expect(screen.getByText('$9.99')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
    expect(screen.getByText(/no subscription or automatic renewal/i)).toBeInTheDocument();
    expect(screen.getAllByText('Tax included · one-time purchase')).toHaveLength(2);
    expect(screen.getByText('Upgrade later for $10')).toBeInTheDocument();
    expect(screen.getByText(/your total stays \$19\.99/i)).toBeInTheDocument();
    expect(screen.getByText(/1 role\/JD slot, 3 tailoring uses, 3 re-scans, and 5 ATS exports/i)).toBeInTheDocument();
    expect(screen.getByText(/no extra report or Career Coach quota/i)).toBeInTheDocument();
    expect(screen.getByText('30-day Career Growth plan')).toBeInTheDocument();
    expect(screen.getByText('90-day Career Growth plan')).toBeInTheDocument();
    expect(screen.getByText('Resume Builder from scratch')).toBeInTheDocument();
    expect(screen.getByText('Cover Letter Builder')).toBeInTheDocument();
    expect(screen.getByText('Text Mock Interviews')).toBeInTheDocument();
    expect(screen.getByText('Negotiation Planner')).toBeInTheDocument();
  });

  it('exposes the free route only through its independent card CTA', () => {
    render(<PricingCards />);

    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start free career test' })).toHaveAttribute('href', '/test');
  });

  it('preserves and encodes the assessment id on each paid CTA and requires a test when it is missing', () => {
    const { unmount } = render(<PricingCards assessmentId="asmt 123&plan=resume" />);
    expect(screen.getByRole('link', { name: 'Get the full report' })).toHaveAttribute(
      'href',
      '/checkout?plan=report&assessment_id=asmt%20123%26plan%3Dresume',
    );
    expect(screen.getByRole('link', { name: 'Get the Resume Direction Pack' })).toHaveAttribute(
      'href',
      '/checkout?plan=resume&assessment_id=asmt%20123%26plan%3Dresume',
    );

    unmount();
    render(<PricingCards />);
    expect(screen.getByRole('link', { name: 'Get the full report' })).toHaveAttribute('href', '/test?plan=report');
    expect(screen.getByRole('link', { name: 'Get the Resume Direction Pack' })).toHaveAttribute('href', '/test?plan=resume');
  });
});
