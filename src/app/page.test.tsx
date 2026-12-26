import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import Home from './page';
import { top, sample } from '@/components/home/Sample';
import { Header } from '@/components/Header';
import { vi } from 'vitest';
vi.mock('@/components/AuthControls', () => ({ AuthControls: () => <button>Sign in</button> }));

describe('Home page', () => {
  it('keeps tools reachable in the live home header and in the directory', () => {
    render(
      <>
        <Header />
        <Home />
      </>,
    );
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByRole('link', { name: 'ATS Resume Checker' })).toHaveAttribute(
      'href',
      '/ats-resume-checker',
    );
    for (const path of ['/pricing', '/blog'])
      expect(nav.querySelector('a[href="' + path + '"]')).toBeTruthy();
    const trigger = within(nav).getByRole('button', { name: 'Career tools' });
    fireEvent.click(trigger);
    const menu = document.getElementById('tool-panel')!;
    expect(menu).toBeVisible();
    const directory = screen.getByRole('region', { name: 'Career tools' });
    for (const path of [
      '/resume-templates',
      '/workspace/resumes/new',
      '/workspace/cover-letters/new',
      '/interview-prep',
      '/workspace/interview-practice/new',
      '/workspace/mock-interviews/new',
      '/workspace/negotiations/new',
      '/careers',
      '/growth',
      '/workspace?tab=coach&open=1',
      '/workspace?tab=jobs&open=1',
      '/workspace?tab=tools#career-toolkit',
    ]) {
      expect(directory.querySelector('a[href="' + path + '"]')).toBeVisible();
      const destination = /\/(interview-practice|mock-interviews|negotiations)\/new$/.test(path) ? path.slice(0,-4) : path;
      expect(menu.querySelector('a[href="' + destination + '"]')).toBeVisible();
    }
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(menu).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
  it('shows a reproducible assessment example beside a single test action', () => {
    const { container } = render(<Home />);
    const hero = within(screen.getByRole('region', { name: 'Free Career Test' }));
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(hero.getAllByRole('link')).toHaveLength(1);
    expect(hero.getByRole('link', { name: 'Start Free Career Test' })).toHaveAttribute('href', '/test');
    const card = hero.getByRole('figure', { name: 'Example career match' });
    expect(card).toHaveTextContent(top.title);
    expect(card).toHaveTextContent(top.matchScore + '/100');
    expect(top.title).toBe('Survey Researchers');
    expect(sample.careerMatches.map((m) => m.matchScore)).toEqual([96, 93, 89, 89, 88]);
    expect(container.querySelectorAll('.category')).toHaveLength(8);
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'View Sample Report' })).toHaveAttribute(
      'href',
      '/report/sample',
    );
  });
  it('keeps the FAQ markup in sync with on-page answers and preserves the free offer', () => {
    const { container } = render(<Home />);
    const json = Array.from(container.querySelectorAll('script[type="application/ld+json"]'), (s) =>
      JSON.parse(s.textContent || '{}'),
    );
    expect(json.find((x) => x['@type'] === 'WebApplication').offers.price).toBe('0.00');
    const list = Array.from(container.querySelectorAll('.answers details'), (d) => ({
      name: d.querySelector('summary')?.textContent,
      acceptedAnswer: { text: d.querySelector('p')?.textContent },
    }));
    expect(list).toHaveLength(11);
    expect(json.find((x) => x['@type'] === 'FAQPage').mainEntity).toMatchObject(list);
  });
});
