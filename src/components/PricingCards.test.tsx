import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PricingCards } from './PricingCards';

const pricingPageSource = readFileSync(join(process.cwd(), 'src', 'app', 'pricing', 'page.tsx'), 'utf8');

describe('PricingCards', () => {
  afterEach(() => {
    cleanup();
  });

  it('does not publish the obsolete payment-unavailable disclosure', () => {
    expect(pricingPageSource).not.toContain('Payments are not currently live');
    expect(pricingPageSource).toContain('A paid order is created only after a secure provider-hosted checkout is completed and verified.');
    expect(pricingPageSource).toContain('Read the Refund Policy');
  });

  it('shows the frozen free and one-time paid options with a concise upgrade recovery path', () => {
    const { container } = render(<PricingCards />);

    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('Full Career Report')).toBeInTheDocument();
    expect(screen.getByText('Resume Direction Pack')).toBeInTheDocument();
    expect(screen.getByText('$0')).toBeInTheDocument();
    expect(screen.getByText('$9.99')).toBeInTheDocument();
    expect(screen.getByText('$19.99')).toBeInTheDocument();
    expect(screen.getByText(/no subscription or automatic renewal/i)).toBeInTheDocument();
    expect(screen.getAllByText('Tax included · one-time purchase')).toHaveLength(2);
    const upgradeNote = container.querySelector('.public-v5-addon-note');
    expect(upgradeNote).toBeInTheDocument();
    expect(within(upgradeNote as HTMLElement).getByText('Already bought the $9.99 Full Career Report?')).toBeInTheDocument();
    expect(within(upgradeNote as HTMLElement).getByText(/upgrade within 30 days for \$10/i)).toBeInTheDocument();
    expect(within(upgradeNote as HTMLElement).getByText(/your total stays \$19\.99/i)).toBeInTheDocument();
    expect(within(upgradeNote as HTMLElement).getByRole('link', { name: 'Check upgrade eligibility' })).toHaveAttribute('href', '/workspace?tab=reports');
    expect(within(upgradeNote as HTMLElement).queryByText(/1 role\/JD slot|3 tailoring uses|no extra report/i)).not.toBeInTheDocument();
    expect(screen.getByText('30-day Career Growth plan')).toBeInTheDocument();
    expect(screen.getByText('90-day Career Growth plan')).toBeInTheDocument();
    expect(screen.getByText('Resume Builder from scratch')).toBeInTheDocument();
    expect(screen.getByText('Cover Letter Builder')).toBeInTheDocument();
    expect(screen.getByText('Text Mock Interviews')).toBeInTheDocument();
    expect(screen.getByText('Negotiation Planner')).toBeInTheDocument();
    expect(screen.getByText('12 selectable ATS-friendly layouts built from 7 core templates')).toBeInTheDocument();
    expect(screen.getByText(/private builders and exports require Google sign-in, verified Resume Direction Pack access/i)).toBeInTheDocument();
    expect(screen.getByText(/once your report is generated and made available online, the digital service is considered delivered/i)).toBeInTheDocument();
    expect(screen.getByText(/not downloading the PDF does not by itself make the purchase undelivered/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Refund Policy' })).toHaveAttribute('href', '/refund-policy');
    expect(screen.queryByText(/payments are not currently live/i)).not.toBeInTheDocument();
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
