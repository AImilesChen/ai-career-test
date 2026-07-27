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
    expect(screen.queryByRole('link', { name: /Start free assessment/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Start Free Career Test/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Career Growth Workspace/i })).toHaveAttribute('href', '/growth');
    expect(container.querySelectorAll('.career-orbit-actions a')).toHaveLength(1);
    expect(container.querySelector('[data-signal-navigator]')).not.toHaveAttribute('aria-hidden');
  });

  it('uses the animated orbit graphic itself as the five-stage control', () => {
    const { container } = render(<SignalNavigator />);

    expect(container.querySelector('[data-radar-sweep]')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-career-orbit-ring]')).toHaveLength(3);
    expect(container.querySelectorAll('[data-career-orbit-node]')).toHaveLength(5);
    expect(container.querySelectorAll('[data-career-stage-icon]')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Discover strengths' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Strengths Discover strengths' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Build a 30\/90-day plan/i }));

    expect(screen.getByRole('button', { name: /Build a 30\/90-day plan/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: /Career path stage details/i })).toHaveTextContent('Turn one direction into weekly actions');
    expect(screen.getByRole('region', { name: /Career path stage details/i })).toHaveTextContent('30 or 90 days');
    expect(container.querySelector('.career-orbit-map')).toHaveStyle({ '--orbit-stage-angle': '144deg' });
    expect(container.querySelector('[data-orbit-glider]')).toHaveAttribute('data-active-stage', '3');

    fireEvent.click(screen.getByRole('button', { name: /Review and adjust/i }));
    expect(screen.getByRole('region', { name: /Career path stage details/i })).toHaveTextContent('Step 05 · Weekly review');
    expect(container.querySelector('[data-orbit-glider]')).toHaveAttribute('data-active-stage', '5');
  });

  it('supports arrow, home, and end navigation across orbit nodes', () => {
    render(<SignalNavigator />);
    const first = screen.getByRole('button', { name: /Discover strengths/i });

    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: /Choose a direction/i })).toHaveFocus();
    expect(screen.getByRole('button', { name: /Choose a direction/i })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
    expect(screen.getByRole('button', { name: /Review and adjust/i })).toHaveFocus();

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' });
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute('aria-pressed', 'true');
  });

  it('discloses that the personal plan requires a qualifying purchase', () => {
    const page = readFileSync(join(process.cwd(), 'src/app/page.tsx'), 'utf8');
    expect(page).toContain('A qualifying report purchase unlocks your personal plan');
  });

  it('defines a reduced-motion fallback for path animation', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/\.career-orbit-ring\s*,\s*\.career-orbit-sweep\s*,\s*\.career-orbit-ambient\s*\{[^}]*animation\s*:\s*none/);
    expect(css).toMatch(/\.career-orbit-glider\s*\{[^}]*transition\s*:\s*none/);
  });
});
