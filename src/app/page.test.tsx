import { render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import Home from './page';
import { top, sample } from '@/components/home/Sample';
describe('Home page', () => {
  it('shows a reproducible assessment example beside a single test action', () => {
    const { container } = render(<Home />);
    const hero = within(screen.getByRole('region', { name: 'Free Career Test' }));
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(hero.getAllByRole('link')).toHaveLength(1);
    expect(hero.getByRole('link', { name: 'Start Free Career Test' })).toHaveAttribute('href', '/test');
    const card = hero.getByRole('figure', { name: 'Example career match' });
    expect(card).toHaveTextContent(top.title);
    expect(card).toHaveTextContent(top.matchScore + '/100');
    expect(top.title).toBe('Research Analyst');
    expect(sample.careerMatches.map((m) => m.matchScore)).toEqual([91, 89, 88, 86, 85]);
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
