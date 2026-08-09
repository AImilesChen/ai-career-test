import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';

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
  it('makes free discovery routes and every P0 career tool visible without signing in', () => {
    render(<Header />);

    const desktop = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(desktop).getByRole('link', { name: 'Free Career Test' })).toHaveAttribute('href', '/#how-it-works');
    expect(within(desktop).getByRole('link', { name: 'Explore Careers Free' })).toHaveAttribute('href', '/careers');
    expect(within(desktop).getByRole('link', { name: 'Interview Prep Free' })).toHaveAttribute('href', '/interview-prep');

    const trigger = within(desktop).getByRole('button', { name: 'Career Tools' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const tools = screen.getByRole('navigation', { name: 'Career tools' });
    for (const [label, href, description] of toolLinks) {
      expect(within(tools).getByRole('link', { name: new RegExp(label) })).toHaveAttribute('href', href);
      expect(within(tools).getByText(description)).toBeInTheDocument();
    }
    expect(screen.getAllByRole('button', { name: 'Sign in' }).length).toBeGreaterThan(0);
  });

  it('groups free resources and career tools in the mobile menu with plain-language purposes', () => {
    render(<Header />);
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));

    const mobile = screen.getByRole('dialog', { name: 'Mobile navigation' });
    expect(within(mobile).getByText('START HERE')).toBeInTheDocument();
    expect(within(mobile).getByText('FREE RESOURCES')).toBeInTheDocument();
    expect(within(mobile).getByText('CAREER TOOLS')).toBeInTheDocument();
    expect(within(mobile).getByText('PLANS')).toBeInTheDocument();
    expect(within(mobile).getByRole('link', { name: /Free Career Test/ })).toHaveAttribute('href', '/#how-it-works');
    expect(within(mobile).getByRole('link', { name: /Explore Careers/ })).toHaveAttribute('href', '/careers');
    expect(within(mobile).getByRole('link', { name: /Interview Prep/ })).toHaveAttribute('href', '/interview-prep');

    for (const [label, href, description] of toolLinks) {
      expect(within(mobile).getByRole('link', { name: new RegExp(label) })).toHaveAttribute('href', href);
      expect(within(mobile).getByText(description)).toBeInTheDocument();
    }
    expect(within(mobile).getByRole('link', { name: /Pricing/ })).toHaveAttribute('href', '/pricing');
  });
});
