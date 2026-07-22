import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HomepageSections } from './HomepageSections';

afterEach(cleanup);

describe('HomepageSections', () => {
  it('shows the product scope before asking visitors to commit', () => {
    render(<HomepageSections />);

    const stats = screen.getByTestId('signal-stats');
    expect(within(stats).getByText('40')).toBeInTheDocument();
    expect(within(stats).getByText('4')).toBeInTheDocument();
    expect(within(stats).getByText('10 min')).toBeInTheDocument();
    expect(within(stats).getByText('1')).toBeInTheDocument();
  });

  it('previews both the assessment experience and the report value', () => {
    render(<HomepageSections />);

    expect(screen.getByText('Sample question · preview only')).toBeInTheDocument();
    expect(screen.getAllByTestId('sample-answer')).toHaveLength(4);
    expect(screen.getByText('Career Direction Score')).toBeInTheDocument();
    expect(screen.getByText('84')).toBeInTheDocument();
    expect(screen.getByText('30 / 60 / 90-day roadmap')).toBeInTheDocument();
  });

  it('shows the confirmed one-time options without subscription language', () => {
    const { container } = render(<HomepageSections />);

    const pricing = screen.getByTestId('home-pricing');
    expect(within(pricing).getByText('$0.00')).toBeInTheDocument();
    expect(within(pricing).getByText('$9.99')).toBeInTheDocument();
    expect(within(pricing).getByText('$19.99')).toBeInTheDocument();
    expect(within(pricing).getAllByText(/tax included/i)).toHaveLength(2);
    expect(container.textContent).not.toMatch(/subscribe|monthly|automatic renewal/i);
  });

  it('keeps the main conversion routes explicit', () => {
    render(<HomepageSections />);

    expect(screen.getByRole('link', { name: 'Start the free test' })).toHaveAttribute('href', '/test');
    expect(screen.getByRole('link', { name: 'Explore the sample report' })).toHaveAttribute('href', '/report/sample');
    expect(screen.getByRole('link', { name: 'Compare report options' })).toHaveAttribute('href', '/pricing');
  });

  it('identifies the audiences and closes with a single primary action', () => {
    render(<HomepageSections />);

    expect(screen.getByText('Career changers')).toBeInTheDocument();
    expect(screen.getByText('Adults feeling stuck')).toBeInTheDocument();
    expect(screen.getByText('Students choosing a path')).toBeInTheDocument();
    expect(screen.getByText('Workers adapting to AI')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ready to explore a clearer direction?' })).toBeInTheDocument();
  });
});
