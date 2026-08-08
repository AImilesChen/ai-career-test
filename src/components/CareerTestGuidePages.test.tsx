import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CareerTestGuidePage, { generateMetadata, generateStaticParams } from '@/app/resources/career-test/[slug]/page';
import Home from '@/app/page';
import sitemap from '@/app/sitemap';
import { careerTestGuidePaths, careerTestGuides } from '@/lib/career-test-guides';

vi.mock('@/lib/server/journey-catalog', () => ({
  isPublicCatalogEnabled: () => false,
  listSitemapCatalogSlugs: async () => [],
}));

const expected = [
  ['what-is-a-career-test', 'What Is a Career Test and What Can It Tell You?'],
  ['how-to-choose-a-career-test', 'How to Choose a Career Test'],
  ['how-to-answer-career-test-questions', 'How to Answer Career Test Questions Honestly'],
  ['how-long-does-a-career-test-take', 'How Long Does a Career Test Take?'],
  ['how-to-interpret-career-test-results', 'How to Interpret Career Test Results'],
  ['what-to-do-after-a-career-test', 'What to Do After a Career Test'],
] as const;

afterEach(() => cleanup());

describe('P2 Career Test tutorial cluster', () => {
  it('freezes exactly six before, during, and after-test routes', () => {
    expect(careerTestGuides).toHaveLength(6);
    expect(generateStaticParams()).toEqual(expected.map(([slug]) => ({ slug })));
    expect(careerTestGuidePaths).toEqual(expected.map(([slug]) => `/resources/career-test/${slug}`));
    expect(careerTestGuides.map(({ stage }) => stage)).toEqual(['before', 'before', 'during', 'during', 'after', 'after']);
    expect(new Set(careerTestGuides.map(({ title }) => title)).size).toBe(6);
    expect(new Set(careerTestGuides.map(({ description }) => description)).size).toBe(6);
  });

  it('publishes all six approved routes in the sitemap', async () => {
    const urls = (await sitemap()).map(({ url }) => url);
    expect(careerTestGuidePaths.every((path) => urls.includes(`https://aicareertest.work${path}`))).toBe(true);
  });

  it('adds one compact visible tutorial entry on the career-test home page', () => {
    render(<Home />);
    const section = screen.getByRole('heading', { level: 2, name: 'Career Test Guides' }).closest('section');
    expect(section).not.toBeNull();
    expect(within(section as HTMLElement).getAllByRole('link')).toHaveLength(6);
  });

  it.each(expected)('renders unique task guidance, schema, and tracked test links for %s', async (slug, h1) => {
    const { container } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug }) }));

    expect(screen.getByRole('heading', { level: 1, name: h1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Short answer' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(7);
    expect(screen.getByRole('link', { name: 'Start the free career test' })).toHaveAttribute('href', '/test');
    expect(screen.getByRole('link', { name: 'See a sample career report' })).toHaveAttribute('href', '/report/sample');

    const related = screen.getByRole('heading', { level: 2, name: 'Related career test guides' }).closest('section');
    expect(related).not.toBeNull();
    expect(within(related as HTMLElement).getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/resources/career-test/'))).toHaveLength(3);

    const schemas = Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map((node) => node.textContent || '').join(' ');
    expect(schemas).toContain('Article');
    expect(schemas).toContain('BreadcrumbList');
    expect(schemas).toContain('FAQPage');

    const metadata = await generateMetadata({ params: Promise.resolve({ slug }) });
    expect(metadata).toMatchObject({
      title: { absolute: expect.any(String) },
      description: expect.any(String),
      alternates: { canonical: `/resources/career-test/${slug}` },
    });
  });
});
