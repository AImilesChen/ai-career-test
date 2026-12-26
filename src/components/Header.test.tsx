import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';

const { trackCareerEvent } = vi.hoisted(() => ({ trackCareerEvent: vi.fn() }));

vi.mock('@/lib/analytics', () => ({ trackCareerEvent }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('./AuthControls', () => ({ AuthControls: () => <button type="button">Sign in</button> }));

const resourceGroups = [
  {
    heading: 'CAREER',
    links: [
      ['Explore Careers', '/careers', 'Browse reviewed career paths and entry routes.'],
      ['Career Growth', '/growth', 'Build a practical 30/90-day career action plan.'],
    ],
  },
  {
    heading: 'RESUME',
    links: [
      ['Resume Templates', '/resume-templates', 'Compare 12 layouts built from 7 core templates.'],
      ['My scans','/workspace?tab=resume','Reopen a saved resume review.'],
      ['Resume Builder', '/workspace/resumes/new', 'Create and export a private, evidence-based resume.'],
      ['Cover Letter Builder', '/workspace/cover-letters/new', 'Draft a private cover letter for a specific role.'],
    ],
  },
  {
    heading: 'INTERVIEW',
    links: [
      ['Interview Prep', '/interview-prep', 'Read reviewed interview questions and guidance.'],
      ['Interview Practice', '/workspace/interview-practice', 'Choose one question or run a private mock interview.'],
    ],
  },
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
  it('keeps the approved top-level navigation and exposes all resources in a three-column desktop menu', () => {
    render(<Header />);

    const desktop = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(desktop).getByRole('link', { name: 'Free Career Test' })).toHaveAttribute('href', '/test');
    expect(within(desktop).getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
    expect(within(desktop).getByRole('link', { name: 'Blog' })).toHaveAttribute('href', '/blog');
    expect(within(desktop).queryByRole('link', { name: 'Explore Careers' })).not.toBeInTheDocument();
    expect(within(desktop).getByRole('link',{name:'ATS Resume Checker'})).toHaveAttribute('href','/ats-resume-checker');

    const trigger = within(desktop).getByRole('button', { name: 'Career tools' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const resources = screen.getByRole('navigation', { name: 'Career resources' });
    for (const group of resourceGroups) {
      const section = within(resources).getByRole('region', { name: group.heading });
      for (const [label, href] of group.links) {
        expect(within(section).getByRole('link', { name: new RegExp(label) })).toHaveAttribute('href', href);
        expect(within(section).getAllByRole('link',{name:label})).toHaveLength(1);
      }
    }
    expect(within(resources).queryByText(/^Free$/)).not.toBeInTheDocument();

    const exploreLink = within(resources).getByRole('link', { name: /Explore Careers/ });
    exploreLink.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(exploreLink);
    expect(trackCareerEvent).toHaveBeenCalledWith('navigation_click', { destination: '/careers', placement: 'desktop_header' });

    fireEvent.click(trigger);
    expect(within(desktop).getAllByRole('link',{name:'ATS Resume Checker'})).toHaveLength(1);
    const atsLink = within(desktop).getByRole('link', { name: /ATS Resume Checker/ });
    atsLink.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(atsLink);
    expect(trackCareerEvent).toHaveBeenCalledWith('navigation_click', { destination: '/ats-resume-checker', placement: 'home_header' });
  });

  it('closes the desktop menu on Escape and outside interaction', () => {
    render(<Header />);
    const desktop = screen.getByRole('navigation', { name: 'Main navigation' });
    const trigger = within(desktop).getByRole('button', { name: 'Career tools' });

    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Career resources' })).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Career resources' })).not.toBeInTheDocument();
  });

  it('uses one collapsed Career tools group in the mobile drawer without duplicate links or Free badges', () => {
    render(<Header />);
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));

    const mobile = screen.getByRole('dialog', { name: 'Mobile navigation' });
    expect(within(mobile).getByRole('link', { name: /Free Career Test/ })).toHaveAttribute('href', '/test');
    expect(within(mobile).getByRole('link', { name: /Pricing/ })).toHaveAttribute('href', '/pricing');
    expect(within(mobile).getByRole('link', { name: /Blog/ })).toHaveAttribute('href', '/blog');

    const resourcesTrigger = within(mobile).getByRole('button', { name: 'Career tools' });
    expect(resourcesTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(within(mobile).queryByRole('link', { name: /Explore Careers/ })).not.toBeInTheDocument();
    fireEvent.click(resourcesTrigger);
    expect(resourcesTrigger).toHaveAttribute('aria-expanded', 'true');

    for (const group of resourceGroups) {
      expect(within(mobile).getByText(group.heading)).toBeInTheDocument();
      for (const [label, href] of group.links) {
        expect(within(mobile).getByRole('link', { name: new RegExp(label) })).toHaveAttribute('href', href);
        expect(within(mobile).getAllByRole('link',{name:label})).toHaveLength(1);
      }
    }
    expect(within(mobile).queryByText(/^Free$/)).not.toBeInTheDocument();
  });
});
