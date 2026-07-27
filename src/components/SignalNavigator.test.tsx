import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SignalNavigator } from './SignalNavigator';

describe('SignalNavigator', () => {
  afterEach(cleanup);

  it('presents an honest five-step career planning preview', () => {
    const { container } = render(<SignalNavigator />);

    expect(screen.getByText('From strengths to action')).toBeInTheDocument();
    expect(screen.getByText('Example journey')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-career-path-step]')).toHaveLength(5);
    expect(screen.getByRole('group', { name: /Career planning stages/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Discover strengths/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: /Start free assessment/i })).toHaveAttribute('href', '/test');
    expect(screen.getByRole('link', { name: /Explore Career Growth/i })).toHaveAttribute('href', '/growth');
    expect(container.querySelector('[data-signal-navigator]')).not.toHaveAttribute('aria-hidden');
  });

  it('lets users inspect what each planning stage does', () => {
    render(<SignalNavigator />);

    fireEvent.click(screen.getByRole('button', { name: /Build a 30\/90-day plan/i }));

    expect(screen.getByRole('button', { name: /Build a 30\/90-day plan/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: /Career path stage details/i })).toHaveTextContent('Turn one direction into weekly actions');
    expect(screen.getByRole('region', { name: /Career path stage details/i })).toHaveTextContent('30 or 90 days');
    expect(document.querySelector<HTMLElement>('.career-path-progress')).toHaveStyle({
      '--career-path-progress-desktop': '40%',
      '--career-path-progress-mobile': '110px',
    });

    fireEvent.click(screen.getByRole('button', { name: /Review and adjust/i }));
    expect(screen.getByRole('region', { name: /Career path stage details/i })).toHaveTextContent('Step 05 · Weekly review');
    expect(document.querySelector<HTMLElement>('.career-path-progress')).toHaveStyle({
      '--career-path-progress-desktop': '80%',
      '--career-path-progress-mobile': '220px',
    });
  });

  it('discloses that the personal plan requires a qualifying purchase', () => {
    const page = readFileSync(join(process.cwd(), 'src/app/page.tsx'), 'utf8');
    expect(page).toContain('A qualifying report purchase unlocks your personal plan');
  });

  it('defines a reduced-motion fallback for path animation', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/\.career-path-progress\s*,\s*\.career-path-node::after\s*\{[^}]*animation\s*:\s*none/);
  });
});
