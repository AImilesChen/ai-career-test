import { fireEvent, render, screen } from '@testing-library/react';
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

  it('keeps topic search open while roles and competencies use curated searchable selectors', () => {
    const html = renderToStaticMarkup(<PublicCatalogPage kind="interview" items={[]} />);

    expect(html).toContain('name="q"');
    expect(html).toContain('placeholder="Role, competency, or topic"');
    expect(html.match(/role="combobox"/g)).toHaveLength(2);
    expect(html).toContain('name="career"');
    expect(html).toContain('name="competency"');
    expect(html).not.toContain('<input name="career"');
    expect(html).not.toContain('<input name="competency"');
    expect(html).toContain('Software Engineering');
    expect(html).toContain('Leadership');
    expect(html).toContain('<select name="type"');
  });

  it('aligns paginated collection schema with the self-canonical page URL', () => {
    const html = renderToStaticMarkup(<PublicCatalogPage kind="interview" items={[]} page={2} hasNext />);

    expect(html).toContain('https://aicareertest.work/interview-prep?page=2');
    expect(html).toContain('href="/interview-prep?page=3"');
  });

  it('filters curated choices and submits only the selected role value', () => {
    const { container } = render(<PublicCatalogPage kind="interview" items={[]} />);
    const role = screen.getByRole('combobox', { name: 'Role' });

    fireEvent.focus(role);
    fireEvent.change(role, { target: { value: 'software' } });
    expect(screen.getByRole('option', { name: 'Software Engineering' })).toBeInTheDocument();
    expect(container.querySelector<HTMLInputElement>('input[type="hidden"][name="career"]')?.value).toBe('');
    fireEvent.pointerDown(screen.getByRole('option', { name: 'Software Engineering' }));

    expect(role).toHaveValue('Software Engineering');
    expect(container.querySelector<HTMLInputElement>('input[type="hidden"][name="career"]')?.value).toBe('software-engineering');

    const competency = screen.getByRole('combobox', { name: 'Competency' });
    fireEvent.focus(competency);
    fireEvent.change(competency, { target: { value: 'leader' } });
    fireEvent.click(screen.getByRole('option', { name: 'Leadership' }));
    expect(competency).toHaveValue('Leadership');
    expect(container.querySelector<HTMLInputElement>('input[type="hidden"][name="competency"]')?.value).toBe('leadership');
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

  it('keeps answer-checking guides separate from real interview questions', () => {
    const html = renderToStaticMarkup(<PublicCatalogDetail kind="interview" entry={{ ...entry, interview_type: 'self-check' }} sources={sources} />);
    expect(html).toContain('This is an answer-checking guide, not an interview question.');
    expect(html).toContain('Choose a real question');
    expect(html).not.toContain('/workspace/interview-practice/new?item=');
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
    expect(html).not.toContain('<h1');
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
