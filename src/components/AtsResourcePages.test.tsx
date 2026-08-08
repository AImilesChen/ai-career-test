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

  it.each(expected)('renders unique, indexable content and task links for %s', async (slug, h1) => {
    const { container } = render(await AtsResourcePage({ params: Promise.resolve({ slug }) }));

    expect(screen.getByRole('heading', { level: 1, name: h1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Short answer' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(7);
    expect(screen.getByRole('link', { name: 'Check your resume privately' })).toHaveAttribute('href', '/ats-resume-checker');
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
