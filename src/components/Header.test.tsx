import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';

const { trackCareerEvent } = vi.hoisted(() => ({ trackCareerEvent: vi.fn() }));

vi.mock('@/lib/analytics', () => ({ trackCareerEvent }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('./AuthControls', () => ({ AuthControls: () => <button type="button">Sign in</button> }));

const toolLinks = [
  ['Resume Templates', '/resume-templates', 'Compare 12 layouts built from 7 core templates for free.'],
  ['ATS Resume Checker', '/ats-resume-checker', 'Check how well your resume works with ATS screening.'],
  ['Resume Builder', '/workspace/resumes/new', 'Create and export a private, evidence-based resume.'],
  ['Cover Letter Builder', '/workspace/cover-letters/new', 'Draft a private cover letter for a specific role.'],
  ['Interview Practice', '/workspace/interview-practice', 'Choose one question or run a private mock interview.'],
  ['Career Growth', '/growth', 'Turn your career direction into a 30/90-day action plan.'],
] as const;

beforeEach(() => {
  trackCareerEvent.mockClear();
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe('public product navigation', () => {
  it('keeps the primary actions concise and exposes every existing resource in one desktop dropdown', () => {
    render(<Header />);

    const desktop = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(desktop).getByRole('link', { name: 'Free Career Test' })).toHaveAttribute('href', '/#how-it-works');
    expect(within(desktop).getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
    expect(within(desktop).getByRole('link', { name: 'Blog' })).toHaveAttribute('href', '/blog');
    expect(within(desktop).queryByRole('link', { name: 'Explore Careers Free' })).not.toBeInTheDocument();
    expect(within(desktop).queryByRole('button', { name: 'Career Tools' })).not.toBeInTheDocument();

    const trigger = within(desktop).getByRole('button', { name: 'Career Resources' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const resources = screen.getByRole('navigation', { name: 'Career resources' });
    expect(within(resources).getByText('DISCOVER')).toBeInTheDocument();
    expect(within(resources).getByText('TOOLS')).toBeInTheDocument();
    expect(within(resources).getByRole('link', { name: /Explore Careers/ })).toHaveAttribute('href', '/careers');
    expect(within(resources).getByRole('link', { name: /Interview Prep/ })).toHaveAttribute('href', '/interview-prep');
    for (const [label, href, description] of toolLinks) {
      expect(within(resources).getByRole('link', { name: new RegExp(label) })).toHaveAttribute('href', href);
      expect(within(resources).getByText(description)).toBeInTheDocument();
    }

    const exploreLink = within(resources).getByRole('link', { name: /Explore Careers/ });
    exploreLink.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(exploreLink);
    expect(trackCareerEvent).toHaveBeenCalledWith('navigation_click', { destination: '/careers', placement: 'desktop_header' });
    fireEvent.click(trigger);
    const reopenedResources = screen.getByRole('navigation', { name: 'Career resources' });
    const atsLink = within(reopenedResources).getByRole('link', { name: /ATS Resume Checker/ });
    atsLink.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(atsLink);
    expect(trackCareerEvent).toHaveBeenCalledWith('navigation_click', { destination: '/ats-resume-checker', placement: 'career_tools_menu' });
    expect(screen.getAllByRole('button', { name: 'Sign in' }).length).toBeGreaterThan(0);
  });

  it('closes the desktop dropdown on Escape and outside interaction', () => {
    render(<Header />);
    const desktop = screen.getByRole('navigation', { name: 'Main navigation' });
    const trigger = within(desktop).getByRole('button', { name: 'Career Resources' });

    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Career resources' })).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Career resources' })).not.toBeInTheDocument();
  });

  it('uses a single Career Resources accordion in the mobile drawer without removing any destination', () => {
    render(<Header />);
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));

    const mobile = screen.getByRole('dialog', { name: 'Mobile navigation' });
    expect(within(mobile).getByRole('link', { name: /Free Career Test/ })).toHaveAttribute('href', '/#how-it-works');
    expect(within(mobile).getByRole('link', { name: /Pricing/ })).toHaveAttribute('href', '/pricing');
    expect(within(mobile).getByRole('link', { name: /Blog/ })).toHaveAttribute('href', '/blog');

    const resourcesTrigger = within(mobile).getByRole('button', { name: 'Career Resources' });
    expect(resourcesTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(within(mobile).queryByRole('link', { name: /Explore Careers/ })).not.toBeInTheDocument();
    fireEvent.click(resourcesTrigger);
    expect(resourcesTrigger).toHaveAttribute('aria-expanded', 'true');

    expect(within(mobile).getByRole('link', { name: /Explore Careers/ })).toHaveAttribute('href', '/careers');
    expect(within(mobile).getByRole('link', { name: /Interview Prep/ })).toHaveAttribute('href', '/interview-prep');
    for (const [label, href, description] of toolLinks) {
      expect(within(mobile).getByRole('link', { name: new RegExp(label) })).toHaveAttribute('href', href);
      expect(within(mobile).getByText(description)).toBeInTheDocument();
    }
  });
});
