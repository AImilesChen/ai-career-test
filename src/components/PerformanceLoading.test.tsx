import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Home from '@/app/page';
import { ConsentBanner } from './ConsentBanner';
import { Footer } from './Footer';
import { Header } from './Header';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('./AuthControls', () => ({ AuthControls: () => <button type="button">Sign in</button> }));
vi.mock('next/link', () => ({
  default: ({ children, prefetch, ...props }: React.ComponentProps<'a'> & { prefetch?: boolean }) => (
    <a {...props} data-prefetch={prefetch === undefined ? 'default' : String(prefetch)}>{children}</a>
  ),
}));

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
});

describe('performance loading contracts', () => {
  it('keeps only the primary assessment CTA eligible for automatic hero prefetch', () => {
    render(<Home />);
    const hero = screen.getByRole('heading', { name: 'Free Career Test to Find a Direction That Fits You' }).closest('section');
    expect(hero).not.toBeNull();
    expect(within(hero!).getByRole('link', { name: 'Start Free Career Test' })).toHaveAttribute('data-prefetch', 'default');
    expect(within(hero!).getByRole('link', { name: 'See a sample report' })).toHaveAttribute('data-prefetch', 'false');
    for (const name of [/Explore Careers/, /Interview Prep/, /Resume Templates/, /Open Career Growth Workspace/]) {
      expect(within(hero!).getByRole('link', { name })).toHaveAttribute('data-prefetch', 'false');
    }
  });

  it('does not automatically prefetch secondary header, footer, or consent destinations', () => {
    const { unmount } = render(<Header />);
    const header = screen.getByRole('navigation', { name: 'Main navigation' });
    for (const link of within(header).getAllByRole('link')) {
      expect(link).toHaveAttribute('data-prefetch', 'false');
    }
    unmount();

    const footer = render(<Footer />);
    for (const link of screen.getAllByRole('link').filter((element) => element.getAttribute('href')?.startsWith('/'))) {
      expect(link).toHaveAttribute('data-prefetch', 'false');
    }

    footer.unmount();
    render(<ConsentBanner />);
    expect(screen.getByRole('link', { name: 'Read the Cookie Policy' })).toHaveAttribute('data-prefetch', 'false');
  });

  it('loads growth and practice styles only below the routes that use them', () => {
    const rootLayout = readFileSync(`${process.cwd()}/src/app/layout.tsx`, 'utf8');
    const growthLayout = readFileSync(`${process.cwd()}/src/app/growth/layout.tsx`, 'utf8');
    const workspaceLayout = readFileSync(`${process.cwd()}/src/app/workspace/layout.tsx`, 'utf8');

    expect(rootLayout).not.toContain("import './growth.css'");
    expect(rootLayout).not.toContain("import './practice.css'");
    expect(growthLayout).toContain("import '../growth.css'");
    expect(workspaceLayout).toContain("import '../growth.css'");
    expect(workspaceLayout).toContain("import '../practice.css'");
  });
});
