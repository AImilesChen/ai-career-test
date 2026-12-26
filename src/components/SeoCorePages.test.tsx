import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Home, { metadata as homeMetadata } from '@/app/page';
import AtsResumeCheckerPage, { metadata as atsMetadata } from '@/app/ats-resume-checker/page';
import SlugPage, { generateMetadata } from '@/app/[slug]/page';
import { seoPages } from '@/lib/content';
import nextConfig from '../../next.config';
import { publicCatalogTitle } from '@/lib/public-catalog-metadata';

vi.mock('@/components/resume/ResumeUpload', () => ({
  ResumeUpload: () => <div data-testid="resume-upload">Resume upload</div>,
}));

describe('P0 SEO core pages', () => {
  it('gives the home page a career-test H1, definition, FAQ, and independent metadata', () => {
    const { container } = render(<Home />);

    expect(screen.getByRole('heading', { level: 1, name: /Free Career Test/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'How the career test works' })).toBeInTheDocument();
    expect(screen.getByText('What does the free career test measure?')).toBeInTheDocument();
    const schemas = Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map((node) => node.textContent || '').join(' ');
    expect(schemas).toContain('WebApplication');
    expect(schemas).toContain('FAQPage');
    expect(homeMetadata).toMatchObject({
      title: { absolute: 'Free Career Test – Find Your Top 5 Career Matches' },
      description: expect.stringContaining('free career test'),
      alternates: { canonical: '/' },
    });
  });

  it('expands the ATS checker around real user tasks with matching FAQ schema and links', async () => {
    const { container } = render(await AtsResumeCheckerPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole('heading', { level: 1, name: /ATS Resume Checker/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'What this resume review checks' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Illustrative scan result' })).toBeInTheDocument();
    expect(screen.getByText('De-identified example · no employer score')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'ATS readability checklist' }).children).toHaveLength(4);
    expect(screen.getByRole('region', { name: 'Compare review modes' })).toHaveTextContent('Without a job description');
    expect(screen.getByRole('region', { name: 'Compare review modes' })).toHaveTextContent('With a job description');
    expect(screen.getByRole('region', { name: 'Privacy and limits' })).toHaveTextContent('No made-up pass score');
    expect(screen.getByTestId('resume-upload')).toBeInTheDocument();
    expect(screen.getByRole('heading',{level:1})).toHaveTextContent(/Free ATS\s+Resume Checker/);
    const privacy = screen.getByRole('region', { name: 'Privacy and limits' });
    expect(privacy).toHaveTextContent(/selected resume passages and extracted requirement terms are sent to the official DeepSeek API/i);
    expect(privacy.querySelector('a[href="/privacy"]')).toBeInTheDocument();
    expect(screen.getByText('3 of 4 required skills supported')).toBeInTheDocument();
    const guide = screen.getByRole('region', { name: 'How to use the ATS resume checker' });
    expect(guide.querySelectorAll('figure')).toHaveLength(3);
    expect(guide.querySelectorAll('figure figcaption')).toHaveLength(3);
    expect(guide).toHaveTextContent('Compare your resume with a job description');
    expect(container.querySelectorAll('#example details')).toHaveLength(5);
    expect(screen.getByText('What does the Resume Direction Pack include?')).toBeInTheDocument();
    expect(container.textContent).toContain('BreadcrumbList');
    expect(screen.getByRole('heading', { level: 2, name: 'How to make your resume easier for an ATS to read' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Solve the next resume question' })).toBeInTheDocument();
    expect(screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/resources/ats-resumes/'))).toHaveLength(8);
    expect(screen.getByText('Is this ATS resume checker free?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ATS-friendly resume templates/i })).toHaveAttribute('href', '/resume-templates');
    expect(container.textContent).toContain('FAQPage');
    expect(atsMetadata).toMatchObject({
      title: { absolute: 'Free ATS Resume Checker — Private Resume Review' },
      alternates: { canonical: '/ats-resume-checker' },
    });
  });

  it('keeps the career-test exact phrase restrained while adding semantic depth and page-specific FAQ', async () => {
    const page = await SlugPage({ params: Promise.resolve({ slug: 'career-test' }) });
    const { container } = render(page);

    expect(screen.getByRole('heading', { level: 1, name: 'Career Test with Explainable AI Insights' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Several signals, one clearer view' })).toBeInTheDocument();
    expect(screen.getByText('What does the career test consider?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Compare reviewed career paths/i })).toHaveAttribute('href', '/careers');
    expect(container.textContent).toContain('FAQPage');

    const metadata = await generateMetadata({ params: Promise.resolve({ slug: 'career-test' }) });
    expect(metadata).toMatchObject({
      title: { absolute: 'Career Test with AI Insights — Explore Directions' },
      alternates: { canonical: '/career-test' },
    });
  });

  it('keeps every retained SEO landing page substantial, distinct, canonical, and within the title limit', async () => {
    const titles = new Set<string>();
    for (const [path, content] of Object.entries(seoPages)) {
      expect(content.sections).toHaveLength(3);
      expect(content.example.length).toBeGreaterThan(80);
      expect(content.nextSteps).toHaveLength(3);
      expect(content.faq).toHaveLength(2);
      expect(content.title.length).toBeLessThanOrEqual(65);
      expect(titles.has(content.title)).toBe(false);
      titles.add(content.title);
      const metadata = await generateMetadata({ params: Promise.resolve({ slug: path.slice(1) }) });
      expect(metadata.alternates).toEqual({ canonical: path });
      expect(metadata.title).toEqual({ absolute: content.title });
    }
    expect(seoPages).not.toHaveProperty('/personality-career-test');
  });

  it('redirects the merged personality route and bounds dynamic catalog titles', async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects).toContainEqual({ source: '/personality-career-test', destination: '/career-personality-test', permanent: true });
    expect(publicCatalogTitle('Senior International Customer Experience Transformation Specialist', 'career').length).toBeLessThanOrEqual(65);
    expect(publicCatalogTitle('Tell me about a time you influenced a difficult stakeholder', 'interview').length).toBeLessThanOrEqual(65);
  });
});
