import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AtsResourcePage, { generateMetadata, generateStaticParams } from '@/app/resources/ats-resumes/[slug]/page';
import sitemap from '@/app/sitemap';
import { atsResourcePaths, atsResources } from '@/lib/ats-resources';

vi.mock('@/lib/server/journey-catalog', () => ({
  isPublicCatalogEnabled: () => false,
  listSitemapCatalogSlugs: async () => [],
}));

const expected = [
  ['what-is-an-ats-resume-checker', 'What Is an ATS Resume Checker?'],
  ['how-to-check-if-resume-is-ats-friendly', 'How to Check If Your Resume Is ATS Friendly'],
  ['ats-resume-checker-with-job-description', 'ATS Resume Checker With a Job Description'],
  ['ats-resume-score', 'ATS Resume Score: What It Means and What It Doesn’t'],
  ['ats-resume-keywords', 'ATS Resume Keywords: How to Match a Job Description'],
  ['best-resume-format-for-ats', 'Best Resume Format for ATS'],
  ['common-ats-resume-mistakes', 'Common ATS Resume Mistakes'],
  ['pdf-vs-docx-for-ats', 'PDF vs DOCX for ATS: Which Resume Format Should You Use?'],
] as const;

afterEach(() => cleanup());

describe('P1 ATS content cluster', () => {
  it('freezes exactly the eight approved high-intent routes', () => {
    expect(atsResources).toHaveLength(8);
    expect(generateStaticParams()).toEqual(expected.map(([slug]) => ({ slug })));
    expect(atsResourcePaths).toEqual(expected.map(([slug]) => `/resources/ats-resumes/${slug}`));
    expect(new Set(atsResources.map(({ title }) => title)).size).toBe(8);
    expect(new Set(atsResources.map(({ description }) => description)).size).toBe(8);
  });

  it('publishes all eight approved routes in the sitemap', async () => {
    const urls = (await sitemap()).map(({ url }) => url);
    expect(atsResourcePaths.every((path) => urls.includes(`https://aicareertest.work${path}`))).toBe(true);
  });

  it('presents the format guide as a scannable, task-led article', async () => {
    const { container } = render(await AtsResourcePage({ params: Promise.resolve({ slug: 'best-resume-format-for-ats' }) }));

    expect(container.querySelector('main.ats-format-guide')).not.toBeNull();
    expect(screen.getByRole('region', { name: 'ATS-friendly resume layout' })).toBeInTheDocument();
    const readingOrder = screen.getByRole('list', { name: 'Recommended resume reading order' });
    expect(within(readingOrder).getAllByRole('listitem').map((item) => item.textContent?.replace(/^\d+/, ''))).toEqual(['Contact', 'Summary', 'Experience', 'Education', 'Skills']);

    const shortAnswer = screen.getByRole('region', { name: 'Short answer' });
    expect(within(shortAnswer).getAllByRole('listitem')).toHaveLength(4);
    expect(within(shortAnswer).getByText('Use a clear one-column layout.')).toBeInTheDocument();
    expect(within(shortAnswer).getByText('Test the final PDF or DOCX before applying.')).toBeInTheDocument();

    const guideNav = screen.getByRole('navigation', { name: 'On this page' });
    expect(within(guideNav).getAllByRole('link')).toHaveLength(4);
    const comparison = screen.getByRole('region', { name: 'Resume format comparison' });
    expect(within(comparison).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Reverse chronological', 'Hybrid', 'Functional']);
    const finalChecklist = screen.getByRole('list', { name: 'Final file export checklist' });
    expect(within(finalChecklist).getAllByRole('listitem')).toHaveLength(5);
    expect(within(finalChecklist).getByText('Reopen the exported file.')).toBeInTheDocument();
    expect(within(finalChecklist).getByText('Inspect page breaks.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'ATS resume format FAQ' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Check your final resume file' })).toBeInTheDocument();
  });

  it.each(expected)('renders unique, indexable content and task links for %s', async (slug, h1) => {
    const { container } = render(await AtsResourcePage({ params: Promise.resolve({ slug }) }));

    expect(screen.getByRole('heading', { level: 1, name: h1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Short answer' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(7);
    expect(screen.getAllByRole('link', { name: 'Check your resume privately' })[0]).toHaveAttribute('href', '/ats-resume-checker');
    expect(screen.getByRole('link', { name: 'Compare ATS-friendly resume templates' })).toHaveAttribute('href', '/resume-templates');

    const related = screen.getByRole('heading', { level: 2, name: 'Related ATS resume guides' }).closest('section');
    expect(related).not.toBeNull();
    expect(within(related as HTMLElement).getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/resources/ats-resumes/'))).toHaveLength(3);

    const schemas = Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map((node) => node.textContent || '').join(' ');
    expect(schemas).toContain('Article');
    expect(schemas).toContain('BreadcrumbList');
    expect(schemas).toContain('FAQPage');

    const metadata = await generateMetadata({ params: Promise.resolve({ slug }) });
    expect(metadata).toMatchObject({
      title: { absolute: expect.any(String) },
      description: expect.any(String),
      alternates: { canonical: `/resources/ats-resumes/${slug}` },
    });
  });
});
