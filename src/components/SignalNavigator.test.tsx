import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SignalNavigator } from './SignalNavigator';

describe('SignalNavigator', () => {
  afterEach(cleanup);

  it('renders a layered signal field instead of a static placeholder', () => {
    const { container } = render(<SignalNavigator />);

    expect(container.querySelector('[data-signal-navigator]')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-signal-orbit]')).toHaveLength(3);
    expect(container.querySelectorAll('[data-signal-node]')).toHaveLength(6);
    expect(container.querySelector('[data-radar-sweep]')).toBeInTheDocument();
    expect(container.querySelector('[data-signal-pulse]')).toBeInTheDocument();
  });

  it('keeps decorative motion out of the accessibility tree', () => {
    const { container } = render(<SignalNavigator />);
    expect(container.querySelector('[data-signal-navigator]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('defines a reduced-motion fallback for all continuous hero motion', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/\.signal-orbit\s*,\s*\.signal-sweep\s*,\s*\.signal-pulse\s*,\s*\.signal-core::after\s*\{[^}]*animation\s*:\s*none/);
  });
});
