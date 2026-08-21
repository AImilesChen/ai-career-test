import { readFile } from 'node:fs/promises';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CareerTestGuidePage, { generateMetadata, generateStaticParams } from '@/app/resources/career-test/[slug]/page';
import Home from '@/app/page';
import sitemap from '@/app/sitemap';
import { careerTestGuidePaths, careerTestGuides } from '@/lib/career-test-guides';

const analyticsSpies = vi.hoisted(() => ({ trackCareerEvent: vi.fn() }));

vi.mock('@/lib/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/analytics')>()),
  trackCareerEvent: analyticsSpies.trackCareerEvent,
}));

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

afterEach(() => {
  cleanup();
  analyticsSpies.trackCareerEvent.mockClear();
});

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

  it('makes each home-page guide card one explicit, stage-guided article link', () => {
    render(<Home />);
    const section = screen.getByRole('heading', { level: 2, name: 'Career Test Guides' }).closest('section');
    expect(section).not.toBeNull();
    const guideSection = section as HTMLElement;
    expect(within(guideSection).getByText('Choose the guide that matches where you are: before, during, or after your career test.')).toBeInTheDocument();

    const links = within(guideSection).getAllByRole('link');
    expect(links).toHaveLength(6);
    links.forEach((link, index) => {
      const guide = careerTestGuides[index];
      expect(link).toHaveClass('career-guide-card');
      expect(link).toHaveAttribute('href', `/resources/career-test/${guide.slug}`);
      expect(link).toHaveAttribute('aria-label', `${guide.h1} — Read guide`);
      expect(link.querySelector('article')).not.toBeNull();
      expect(within(link).getByText(guide.stage)).toBeInTheDocument();
      expect(within(link).getByRole('heading', { level: 3, name: guide.h1 })).toBeInTheDocument();
      expect(within(link).getByText(guide.description)).toBeInTheDocument();
      expect(within(link).getByText('Read guide')).toBeInTheDocument();
    });
  });

  it('defines visible hover, focus, pressed, and reduced-motion states for the whole card', async () => {
    const stylesheet = await readFile('src/app/globals.css', 'utf8');

    expect(stylesheet).toMatch(/\.career-guide-card\{[^}]*cursor:pointer/);
    expect(stylesheet).toMatch(/\.career-guide-card:hover\{[^}]*transform:translateY\(-2px\)/);
    expect(stylesheet).toMatch(/\.career-guide-card:focus-visible\{/);
    expect(stylesheet).toMatch(/\.career-guide-card:active\{/);
    expect(stylesheet).toMatch(/@media\(prefers-reduced-motion:reduce\)\{[\s\S]*\.career-guide-card/);
  });

  it('gives the career-test explainer its approved structured editorial experience', async () => {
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
  });

  it('turns only the career-test chooser into an editorial decision guide', async () => {
    const { container, unmount } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-to-choose-a-career-test' }) }));

    const page = container.querySelector('.career-guide-page-chooser');
    expect(page).not.toBeNull();
    const hero = container.querySelector('.career-guide-hero');
    expect(hero).not.toBeNull();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 1, name: 'How to Choose a Career Test' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Start the Free Career Test' })).toHaveAttribute('href', '/test');
    expect(within(hero as HTMLElement).getByRole('link', { name: 'View a Sample Report' })).toHaveAttribute('href', '/report/sample');
    expect(within(hero as HTMLElement).getByRole('heading', { level: 2, name: 'Five signs to look for' })).toBeInTheDocument();
    expect(container.querySelectorAll('.career-chooser-snapshot li')).toHaveLength(5);

    expect(container.querySelectorAll('.career-guide-toc a')).toHaveLength(4);
    const chapters = Array.from(container.querySelectorAll('.career-guide-chapter'));
    expect(chapters).toHaveLength(4);
    expect(chapters.map((chapter) => chapter.getAttribute('data-chapter-kind'))).toEqual(['decision', 'comparison', 'privacy', 'checklist']);
    expect(container.querySelectorAll('.career-chooser-decision')).toHaveLength(4);
    expect(container.querySelectorAll('.career-guide-comparison-column')).toHaveLength(2);
    expect(container.querySelectorAll('.career-chooser-privacy-row')).toHaveLength(4);
    expect(container.querySelectorAll('.career-chooser-checklist li')).toHaveLength(6);
    expect(within(chapters[1] as HTMLElement).getByRole('link', { name: 'Preview the Sample Report' })).toHaveAttribute('href', '/report/sample');
    expect(within(chapters[2] as HTMLElement).getByRole('link', { name: 'Read the AI Policy' })).toHaveAttribute('href', '/ai-policy');
    expect(within(chapters[2] as HTMLElement).getByRole('link', { name: 'Refund Policy' })).toHaveAttribute('href', '/refund-policy');

    const evidence = screen.getByRole('heading', { level: 2, name: 'Verify before you decide' }).closest('section');
    expect(evidence).not.toBeNull();
    expect(within(evidence as HTMLElement).getByRole('link', { name: 'View the methodology' })).toHaveAttribute('href', '/methodology');
    expect(within(evidence as HTMLElement).getByRole('link', { name: 'Read the privacy policy' })).toHaveAttribute('href', '/privacy');
    expect(within(evidence as HTMLElement).getByRole('link', { name: 'Preview the sample report' })).toHaveAttribute('href', '/report/sample');
    expect(within(evidence as HTMLElement).getByRole('link', { name: 'Review free and paid options' })).toHaveAttribute('href', '/pricing');

    const related = screen.getByRole('heading', { level: 2, name: 'Related career test guides' }).closest('section');
    expect(related).not.toBeNull();
    const relatedSample = within(related as HTMLElement).getByRole('link', { name: 'See a sample career report' });
    const relatedTest = within(related as HTMLElement).getByRole('link', { name: 'take the free career test' });
    relatedSample.addEventListener('click', (event) => event.preventDefault());
    relatedTest.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(relatedSample);
    fireEvent.click(relatedTest);
    expect(analyticsSpies.trackCareerEvent).toHaveBeenCalledWith('content_cta_click', { content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_related' });
    expect(analyticsSpies.trackCareerEvent).toHaveBeenCalledWith('content_cta_click', { content_type: 'career_test_guide', destination: '/test', placement: 'guide_related' });
    expect(screen.getByRole('heading', { level: 2, name: 'Choose a test that helps you act—not one that decides for you.' })).toBeInTheDocument();

    unmount();
    const explainer = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'what-is-a-career-test' }) }));
    expect(explainer.container.querySelector('.career-guide-page-chooser')).toBeNull();
    explainer.unmount();
    const genericSibling = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-to-answer-career-test-questions' }) }));
    expect(genericSibling.container.querySelector('.career-guide-page-chooser')).toBeNull();
  });

  it('turns only the answer guide into a practical, scannable answering guide', async () => {
    const { container, unmount } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-to-answer-career-test-questions' }) }));

    const page = container.querySelector('.career-guide-page-answering');
    expect(page).not.toBeNull();
    const hero = container.querySelector('.career-answer-hero');
    expect(hero).not.toBeNull();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 1, name: 'How to Answer Career Test Questions Honestly' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 2, name: 'Short answer' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Start the Free Career Test' })).toHaveAttribute('href', '/test');
    expect(within(hero as HTMLElement).getByText(/Reviewed by the AI Career Test editorial team/)).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByText('Private by design · Evidence-led guidance')).toBeInTheDocument();

    const framework = screen.getByRole('heading', { level: 2, name: 'The 60-second answer framework' }).closest('section');
    expect(framework).not.toBeNull();
    expect(within(framework as HTMLElement).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.queryByRole('navigation', { name: 'On this page' })).not.toBeInTheDocument();

    const chapters = Array.from(container.querySelectorAll('.career-answer-principle'));
    expect(chapters).toHaveLength(4);
    expect(chapters.map((chapter) => chapter.getAttribute('data-answer-kind'))).toEqual(['usual-pattern', 'separate-signals', 'drop-performance', 'pause-purposefully']);
    for (const chapter of chapters) {
      expect(within(chapter as HTMLElement).getByText('Good answer')).toBeInTheDocument();
      expect(within(chapter as HTMLElement).getByText('Avoid')).toBeInTheDocument();
      expect(within(chapter as HTMLElement).getByText('Example question')).toBeInTheDocument();
    }

    expect(screen.getByRole('heading', { level: 2, name: 'When two answers both fit' })).toBeInTheDocument();
    const checklist = screen.getByRole('heading', { level: 2, name: 'Before you submit' }).closest('section');
    expect(checklist).not.toBeNull();
    expect(within(checklist as HTMLElement).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Read our methodology' })).toHaveAttribute('href', '/methodology');
    expect(screen.getByRole('heading', { level: 2, name: 'Ready to answer as yourself?' })).toBeInTheDocument();

    const related = screen.getByRole('heading', { level: 2, name: 'Related career test guides' }).closest('section');
    expect(related).not.toBeNull();
    expect(within(related as HTMLElement).getByRole('link', { name: 'See a Sample Report' })).toHaveClass('btn', 'btn-secondary');
    expect(within(related as HTMLElement).getByRole('link', { name: 'Start the Free Career Test' })).toHaveClass('btn', 'btn-primary');

    unmount();
    const chooser = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-to-choose-a-career-test' }) }));
    expect(chooser.container.querySelector('.career-guide-page-answering')).toBeNull();
    chooser.unmount();
    const genericSibling = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-long-does-a-career-test-take' }) }));
    expect(genericSibling.container.querySelector('.career-guide-page-answering')).toBeNull();
  });

  it('turns only the interpretation guide into a practical result-reading framework', async () => {
    const { container, unmount } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-to-interpret-career-test-results' }) }));

    const page = container.querySelector('.career-interpret-page');
    expect(page).not.toBeNull();
    const hero = container.querySelector('.career-interpret-hero');
    expect(hero).not.toBeNull();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 1, name: 'How to Interpret Career Test Results' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByText('Interpreting results')).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByText(/Reviewed by the AI Career Test editorial team/)).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Read our methodology' })).toHaveAttribute('href', '/methodology');
    expect(within(hero as HTMLElement).getByRole('heading', { level: 2, name: 'Short answer' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Open the sample career report' })).toHaveAttribute('href', '/report/sample');
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Start the free career test' })).toHaveAttribute('href', '/test');
    expect(screen.queryByRole('navigation', { name: 'On this page' })).not.toBeInTheDocument();

    const chapters = Array.from(container.querySelectorAll('.career-interpret-section'));
    expect(chapters).toHaveLength(4);
    expect(chapters.map((chapter) => chapter.getAttribute('data-interpret-kind'))).toEqual(['signals', 'score-boundary', 'triage', 'research']);
    expect(container.querySelectorAll('.career-interpret-signal')).toHaveLength(4);
    expect(screen.getByRole('heading', { level: 2, name: 'A match percentage is not a probability' })).toBeInTheDocument();
    expect(container.querySelectorAll('.career-interpret-triage article')).toHaveLength(3);
    expect(container.querySelectorAll('.career-interpret-compare li')).toHaveLength(5);

    const conversion = screen.getByRole('heading', { level: 2, name: 'Put this framework into practice' }).closest('section');
    const related = screen.getByRole('heading', { level: 2, name: 'Related career test guides' }).closest('section');
    expect(conversion).not.toBeNull();
    expect(related).not.toBeNull();
    expect(within(conversion as HTMLElement).getByRole('link', { name: 'Review a sample career report' })).toHaveAttribute('href', '/report/sample');
    expect(within(conversion as HTMLElement).getByRole('link', { name: 'Take the free career test' })).toHaveAttribute('href', '/test');
    expect((conversion as HTMLElement).compareDocumentPosition(related as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    unmount();
    const sibling = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'what-to-do-after-a-career-test' }) }));
    expect(sibling.container.querySelector('.career-interpret-page')).toBeNull();
  });

  it('turns only the post-test guide into a seven-step evidence plan', async () => {
    const { container, unmount } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'what-to-do-after-a-career-test' }) }));

    const page = container.querySelector('.career-after-page');
    expect(page).not.toBeNull();
    const hero = container.querySelector('.career-after-hero');
    expect(hero).not.toBeNull();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 1, name: 'What to Do After a Career Test' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByText(/By AI Career Test · Updated August 17, 2026/)).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Methodology' })).toHaveAttribute('href', '/methodology');
    expect(within(hero as HTMLElement).getByRole('link', { name: 'See a sample career report' })).toHaveAttribute('href', '/report/sample');
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Start the free career test' })).toHaveAttribute('href', '/test');
    expect(within(hero as HTMLElement).getByRole('heading', { level: 2, name: 'Your seven-step action plan' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getAllByRole('listitem')).toHaveLength(7);
    expect(screen.queryByRole('navigation', { name: 'On this page' })).not.toBeInTheDocument();

    const steps = Array.from(container.querySelectorAll('.career-after-step'));
    expect(steps).toHaveLength(7);
    expect(steps.map((step) => step.getAttribute('data-after-kind'))).toEqual([
      'review', 'shortlist', 'research', 'constraints', 'conversations', 'experiment', 'decision',
    ]);
    expect(screen.getByRole('heading', { level: 2, name: 'Check why each direction matched' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Set a dated 30-day decision point' })).toBeInTheDocument();

    const comparison = screen.getByRole('heading', { level: 2, name: 'Career shortlist comparison' }).closest('section');
    expect(comparison).not.toBeNull();
    expect(within(comparison as HTMLElement).getAllByRole('columnheader')).toHaveLength(4);
    expect(within(comparison as HTMLElement).getAllByRole('row')).toHaveLength(4);
    expect(within(comparison as HTMLElement).getByText('Copy these interview questions')).toBeInTheDocument();
    expect(within(comparison as HTMLElement).getAllByRole('listitem')).toHaveLength(4);

    const conversion = screen.getByRole('heading', { level: 2, name: 'Turn one direction into your next experiment' }).closest('section');
    const related = screen.getByRole('heading', { level: 2, name: 'Related career test guides' }).closest('section');
    expect(conversion).not.toBeNull();
    expect(related).not.toBeNull();
    expect(within(conversion as HTMLElement).getByRole('link', { name: 'Review a sample career report' })).toHaveAttribute('href', '/report/sample');
    expect((conversion as HTMLElement).compareDocumentPosition(related as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    unmount();
    const sibling = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-to-interpret-career-test-results' }) }));
    expect(sibling.container.querySelector('.career-after-page')).toBeNull();
  });

  it('turns only the duration guide into a compact time-planning page', async () => {
    const { container, unmount } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-long-does-a-career-test-take' }) }));

    const page = container.querySelector('.career-time-page');
    expect(page).not.toBeNull();
    const hero = container.querySelector('.career-time-hero');
    expect(hero).not.toBeNull();
    expect(within(hero as HTMLElement).getByRole('heading', { level: 1, name: 'How Long Does a Career Test Take?' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByText('Test duration')).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByText(/Reviewed by the AI Career Test editorial team/)).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Read our methodology' })).toHaveAttribute('href', '/methodology');
    expect(within(hero as HTMLElement).getByRole('heading', { level: 2, name: 'Short answer' })).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByText('40 questions')).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByText('About 10 minutes')).toBeInTheDocument();
    expect(within(hero as HTMLElement).getByRole('link', { name: 'Start the free career test' })).toHaveAttribute('href', '/test');
    expect(screen.queryByRole('navigation', { name: 'On this page' })).not.toBeInTheDocument();

    expect(container.querySelectorAll('.career-time-factor')).toHaveLength(4);
    expect(screen.getByRole('heading', { level: 2, name: 'Plan a focused 10-minute session' })).toBeInTheDocument();
    expect(container.querySelectorAll('.career-time-checklist li')).toHaveLength(4);
    expect(screen.getByRole('heading', { level: 2, name: 'Know when to pause or continue' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Length is not a quality score' })).toBeInTheDocument();

    const conversion = screen.getByRole('heading', { level: 2, name: 'Ready when you have 10 focused minutes?' }).closest('section');
    const related = screen.getByRole('heading', { level: 2, name: 'Related career test guides' }).closest('section');
    expect(conversion).not.toBeNull();
    expect(related).not.toBeNull();
    expect(within(conversion as HTMLElement).getByRole('link', { name: 'Start the free career test' })).toHaveAttribute('href', '/test');
    expect(within(conversion as HTMLElement).getByRole('link', { name: 'See a sample career report' })).toHaveAttribute('href', '/report/sample');
    expect((conversion as HTMLElement).compareDocumentPosition(related as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    unmount();
    const sibling = render(await CareerTestGuidePage({ params: Promise.resolve({ slug: 'how-to-interpret-career-test-results' }) }));
    expect(sibling.container.querySelector('.career-time-page')).toBeNull();
  });

  it.each(expected)('renders unique task guidance, schema, and tracked test links for %s', async (slug, h1) => {
    const { container } = render(await CareerTestGuidePage({ params: Promise.resolve({ slug }) }));

    expect(screen.getByRole('heading', { level: 1, name: h1 })).toBeInTheDocument();
    const shortAnswerHeading = slug === 'what-is-a-career-test'
      ? 'Career tests in 30 seconds'
      : slug === 'how-to-choose-a-career-test'
        ? 'Five signs to look for'
        : slug === 'what-to-do-after-a-career-test'
          ? 'Your seven-step action plan'
          : 'Short answer';
    expect(screen.getByRole('heading', { level: 2, name: shortAnswerHeading })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(7);
    const primaryLabel = slug === 'what-is-a-career-test' || slug === 'how-to-choose-a-career-test' || slug === 'how-to-answer-career-test-questions' ? 'Start the Free Career Test' : 'Start the free career test';
    const sampleLabel = slug === 'what-is-a-career-test' || slug === 'how-to-answer-career-test-questions' ? 'See a Sample Report' : slug === 'how-to-choose-a-career-test' ? 'View a Sample Report' : slug === 'how-to-interpret-career-test-results' ? 'Open the sample career report' : 'See a sample career report';
    expect(screen.getAllByRole('link', { name: primaryLabel })[0]).toHaveAttribute('href', '/test');
    expect(screen.getAllByRole('link', { name: sampleLabel })[0]).toHaveAttribute('href', '/report/sample');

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
