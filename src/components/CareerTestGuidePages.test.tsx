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

  it('gives only the career-test explainer the approved structured editorial experience', async () => {
    const { container, unmount } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'what-is-a-career-test' }) }));

    const page = container.querySelector('.career-guide-page-featured');
    expect(page).not.toBeNull();
    const hero = container.querySelector('.career-guide-hero');
    expect(hero).not.toBeNull();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 1, name: 'What Is a Career Test and What Can It Tell You?' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Start the Free Career Test' })).toHaveAttribute('href', '/test');
    expect(within(hero as HTMLElement).getByRole('link', { name: 'See a Sample Report' })).toHaveAttribute('href', '/report/sample');
    expect(within(hero as HTMLElement).getByRole('heading', { level: 2, name: 'Career tests in 30 seconds' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 3, name: 'A career test can' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 3, name: 'It cannot' })).toBeInTheDocument();

    expect(container.querySelectorAll('.career-guide-toc a')).toHaveLength(4);
    const chapters = Array.from(container.querySelectorAll('.career-guide-chapter'));
    expect(chapters).toHaveLength(4);
    expect(chapters.map((chapter) => chapter.getAttribute('data-chapter-kind'))).toEqual(['dimensions', 'comparison', 'boundary', 'steps']);
    expect(container.querySelectorAll('.career-guide-dimension')).toHaveLength(4);
    expect(container.querySelectorAll('.career-guide-comparison-column')).toHaveLength(2);
    expect(container.querySelectorAll('.career-guide-constraint')).toHaveLength(7);
    expect(container.querySelectorAll('.career-guide-step')).toHaveLength(4);

    const preview = screen.getByRole('heading', { level: 2, name: 'What you should expect from a useful career report' }).closest('section');
    expect(preview).not.toBeNull();
    expect(within(preview as HTMLElement).getByRole('link', { name: 'View the Sample Report' })).toHaveAttribute('href', '/report/sample');
    expect(screen.getByRole('heading', { level: 2, name: 'A career test should give you better questions—not a permanent label.' })).toBeInTheDocument();

    unmount();
    const sibling = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-to-choose-a-career-test' }) }));
    expect(sibling.container.querySelector('.career-guide-page-featured')).toBeNull();
  });

  it.each(expected)('renders unique task guidance, schema, and tracked test links for %s', async (slug, h1) => {
    const { container } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug }) }));

    expect(screen.getByRole('heading', { level: 1, name: h1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: slug === 'what-is-a-career-test' ? 'Career tests in 30 seconds' : 'Short answer' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(7);
    expect(screen.getAllByRole('link', { name: slug === 'what-is-a-career-test' ? 'Start the Free Career Test' : 'Start the free career test' })[0]).toHaveAttribute('href', '/test');
    expect(screen.getAllByRole('link', { name: slug === 'what-is-a-career-test' ? 'See a Sample Report' : 'See a sample career report' })[0]).toHaveAttribute('href', '/report/sample');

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
