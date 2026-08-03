import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PublicCatalogDetail, PublicCatalogLoading, PublicCatalogPage } from './PublicCatalog';
import { SessionProvider } from '@/components/SessionProvider';

const anonymous = { user: null, access: { resumeDirectionPack: 'required' as const } };
const withAnonymousAccess = (children: React.ReactNode) => <SessionProvider initialSession={anonymous}>{children}</SessionProvider>;

const entry = {
  practice_item_id: 'interview_1',
  slug: 'behavioral-example',
  title: 'Behavioral Interview Example',
  intent: 'Prepare evidence from your own experience.',
  structure: 'Use situation, task, action, and result.',
  evidence_prompts_json: 'Choose evidence you can personally confirm.',
  version: 2,
  reviewed_at: '2026-07-20',
  published_at: '2026-07-21',
};

const sources = [{
  source_url: 'https://example.test/reviewed-source',
  source_title: 'Reviewed source',
  license: 'CC BY 4.0',
  region: 'US',
}];

describe('R3 Batch 2 public catalog copy and disclosure', () => {
  it('renders the frozen public catalog headings and empty states', () => {
    const career = renderToStaticMarkup(<PublicCatalogPage kind="career" items={[]} />);
    const interview = renderToStaticMarkup(<PublicCatalogPage kind="interview" items={[]} />);

    expect(career).toContain('Explore Career Paths');
    expect(career).toContain('Browse career paths at your own pace.');
    expect(career).toContain('No career paths match these filters.');
    expect(interview).toContain('Interview Preparation Library');
    expect(interview).toContain('Use these guides to understand what a question may explore');
    expect(interview).toContain('No preparation guides match these filters.');
  });

  it('keeps public disclosure intact and exposes only an ID/version private-practice action', () => {
    const html = renderToStaticMarkup(<PublicCatalogDetail kind="interview" entry={entry} sources={sources} />);

    expect(html).toContain('Reviewed source');
    expect(html).toContain('CC BY 4.0');
    expect(html).toContain('Sources and review');
    expect(html).toContain('application/ld+json');
    expect(html).toContain('Article');
    expect(html).toContain('BreadcrumbList');
    expect(html).toContain('Practice privately');
    expect(html).toContain('/workspace/interview-practice/new?item=interview_1&amp;version=2');
    expect(html).not.toContain('answer=');
    expect(html).not.toContain('reflection=');
  });

  it('connects free guides to contextual next tasks and labels access before users click', () => {
    const careerHtml = renderToStaticMarkup(withAnonymousAccess(<PublicCatalogDetail kind="career" entry={{
      slug: 'data-analyst', title: 'Data Analyst', summary: 'Use evidence to explain patterns.',
      content_json: JSON.stringify({ common_tasks: ['Review data quality.'] }), version: 1,
    }} sources={sources} />));
    const interviewHtml = renderToStaticMarkup(withAnonymousAccess(<PublicCatalogDetail kind="interview" entry={entry} sources={sources} />));

    expect(careerHtml).toContain('Use your result for this career path');
    expect(careerHtml).toContain('href="/test"');
    expect(careerHtml).toContain('Take the free career test');
    expect(careerHtml).toContain('href="/workspace/resumes/new"');
    expect(careerHtml).toContain('Build a resume for this direction');
    expect(careerHtml).toContain('Free');
    expect(careerHtml).toContain('Sign in · Resume Direction Pack');
    expect(careerHtml).not.toContain('Sign in required');

    expect(interviewHtml).toContain('Turn this guide into interview practice');
    expect(interviewHtml).toContain('/workspace/interview-practice/new?item=interview_1&amp;version=2');
    expect(interviewHtml).toContain('Practice this question privately');
    expect(interviewHtml).toContain('href="/workspace/mock-interviews/new"');
    expect(interviewHtml).toContain('Start a text mock interview');
    expect(interviewHtml).toContain('Sign in · Resume Direction Pack');
    expect(interviewHtml).not.toContain('Sign in required');
  });

  it('renders an accessible loading state for public catalog navigation', () => {
    const html = renderToStaticMarkup(<PublicCatalogLoading />);
    expect(html).toContain('role="status"');
    expect(html).toContain('Loading reviewed guides');
  });

  it('provides accessible pagination so the full launch corpus is discoverable', () => {
    const first = renderToStaticMarkup(<PublicCatalogPage kind="interview" items={[]} page={1} hasNext />);
    const second = renderToStaticMarkup(<PublicCatalogPage kind="interview" items={[]} page={2} hasNext />);
    expect(first).toContain('aria-label="Catalog pages"');
    expect(first).toContain('href="/interview-prep?page=2"');
    expect(second).toContain('href="/interview-prep"');
    expect(second).toContain('href="/interview-prep?page=3"');
  });

  it('marks catalog headings for narrow-viewport wrapping', () => {
    const longTitle = 'A'.repeat(120);
    const list = renderToStaticMarkup(<PublicCatalogPage kind="career" items={[]} />);
    const detail = renderToStaticMarkup(<PublicCatalogDetail kind="interview" entry={{ ...entry, title: longTitle }} sources={sources} />);

    expect(list).toContain('<h1 class="journey-title">Explore Career Paths</h1>');
    expect(detail).toContain(`<h1 class="journey-title">${longTitle}</h1>`);
  });
});
