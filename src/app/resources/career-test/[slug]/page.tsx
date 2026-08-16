import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { TrackedLink } from '@/components/TrackedLink';
import { careerTestGuides, getCareerTestGuide } from '@/lib/career-test-guides';
import { siteUrl } from '@/lib/content';
import { publicPageMetadata } from '@/lib/seo-metadata';

export function generateStaticParams() {
  return careerTestGuides.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const guide = getCareerTestGuide((await params).slug);
  if (!guide) return {};
  const canonical = `/resources/career-test/${guide.slug}`;
  return publicPageMetadata({ title: guide.title, description: guide.description, path: canonical, image: 'career', type: 'article' });
}

const dimensions = [
  { index: '01', title: 'Interests', body: 'Activities, subjects, and problems that naturally hold your attention.' },
  { index: '02', title: 'Work style', body: 'Your preferred pace, structure, environment, and way of collaborating.' },
  { index: '03', title: 'Values', body: 'Priorities such as autonomy, stability, service, creativity, or achievement.' },
  { index: '04', title: 'Strengths and skills', body: 'The abilities you rely on to solve problems and complete meaningful work.' },
] as const;

const usefulSignals = [
  'Shows how your answers connect to each direction',
  'Offers several plausible options',
  'Explains patterns and trade-offs',
  'Gives practical questions and next steps',
  'Encourages further research',
] as const;

const warningSignals = [
  'Gives one “perfect” job with no explanation',
  'Relies on a mysterious score',
  'Claims to predict income or success',
  'Ignores your personal constraints',
  'Pushes certainty instead of investigation',
] as const;

const constraints = ['Location', 'Pay requirements', 'Health', 'Family responsibilities', 'Education access', 'Labor-market conditions', 'Personal priorities'] as const;

const steps = [
  { title: 'Answer from your usual experience', body: 'Respond as yourself, not as the person you think an employer wants.' },
  { title: 'Review the explanations', body: 'Note what feels accurate, surprising, or inconsistent with your experience.' },
  { title: 'Validate the strongest directions', body: 'Compare them with real role profiles, required skills, pay, and working conditions.' },
  { title: 'Run a small experiment', body: 'Speak with someone in the field, try a short project, or explore one relevant skill.' },
] as const;

const reportSignals = [
  { label: 'Pattern', title: 'Primary interests', body: 'The recurring themes behind your answers.' },
  { label: 'Context', title: 'Work preferences', body: 'The environments and ways of working that may suit you.' },
  { label: 'Reasoning', title: 'Fit explanation', body: 'Why each direction was suggested and what still needs checking.' },
  { label: 'Action', title: 'Next steps', body: 'Practical research questions and low-risk experiments.' },
] as const;

export default async function CareerTestGuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const guide = getCareerTestGuide((await params).slug);
  if (!guide) notFound();
  const canonical = `${siteUrl}/resources/career-test/${guide.slug}`;
  const related = guide.relatedSlugs.map((slug) => getCareerTestGuide(slug)).filter((item) => item !== undefined);
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: guide.h1,
    description: guide.description,
    mainEntityOfPage: canonical,
    author: { '@type': 'Organization', name: 'AI Career Test', url: siteUrl },
    publisher: { '@type': 'Organization', name: 'AI Career Test', url: siteUrl },
    datePublished: '2026-08-08',
    dateModified: '2026-08-16',
  };
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Free Career Test', item: siteUrl },
      { '@type': 'ListItem', position: 2, name: guide.h1, item: canonical },
    ],
  };

  if (guide.slug === 'what-is-a-career-test') {
    return <main id="main" className="career-guide-page-featured">
      <ContentAnalytics contentType="career_test_guide" />
      <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>

      <section className="career-guide-hero"><div className="shell career-guide-hero-grid">
        <div className="career-guide-hero-copy">
          <nav className="career-guide-breadcrumb" aria-label="Breadcrumb"><Link href="/">Free Career Test</Link><span aria-hidden="true">/</span><span>{guide.h1}</span></nav>
          <p className="eyebrow">{guide.eyebrow}</p>
          <h1>{guide.h1}</h1>
          <p className="page-intro">{guide.intro}</p>
          <div className="career-guide-actions">
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_primary' }} className="btn btn-primary" href="/test">Start the Free Career Test</TrackedLink>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_primary_secondary' }} className="btn btn-secondary" href="/report/sample">See a Sample Report</TrackedLink>
          </div>
        </div>
        <aside className="career-guide-quick-answer" aria-labelledby="career-guide-quick-answer-heading">
          <p className="career-guide-card-label">At a glance</p>
          <h2 id="career-guide-quick-answer-heading">Career tests in 30 seconds</h2>
          <div className="career-guide-quick-group">
            <h3>A career test can</h3>
            <ul><li>Reveal recurring interests and work preferences</li><li>Suggest directions worth investigating</li><li>Give you practical questions and next steps</li></ul>
          </div>
          <div className="career-guide-quick-group career-guide-quick-limit">
            <h3>It cannot</h3>
            <ul><li>Predict your success</li><li>Guarantee satisfaction or income</li><li>Replace research and personal judgment</li></ul>
          </div>
        </aside>
      </div></section>

      <nav className="career-guide-toc" aria-label="On this page"><div className="shell">
        <strong>On this page</strong>
        <a href="#what-career-tests-measure"><span>01</span>What they measure</a>
        <a href="#what-useful-results-look-like"><span>02</span>Useful results</a>
        <a href="#what-career-tests-cannot-decide"><span>03</span>Limits</a>
        <a href="#how-to-use-results"><span>04</span>How to use results</a>
      </div></nav>

      <section className="career-guide-chapter" data-chapter-kind="dimensions" id="what-career-tests-measure"><div className="shell career-guide-section-grid">
        <header className="career-guide-section-heading"><p className="eyebrow">01 · The signals</p><h2>What a career test usually measures</h2><p>Different assessments use different frameworks, but most examine some combination of these four areas.</p></header>
        <div className="career-guide-dimensions">{dimensions.map((item) => <article className="career-guide-dimension" key={item.title}><span aria-hidden="true">{item.index}</span><div><h3>{item.title}</h3><p>{item.body}</p></div></article>)}</div>
      </div></section>

      <section className="career-guide-chapter" data-chapter-kind="comparison" id="what-useful-results-look-like"><div className="shell career-guide-section-grid">
        <header className="career-guide-section-heading"><p className="eyebrow">02 · Quality check</p><h2>What useful results look like</h2><p>A responsible result explains its reasoning and leaves room for your judgment.</p></header>
        <div className="career-guide-comparison">
          <article className="career-guide-comparison-column is-useful"><p className="career-guide-card-label">Look for</p><h3>A useful result</h3><ul>{usefulSignals.map((signal) => <li key={signal}>{signal}</li>)}</ul></article>
          <article className="career-guide-comparison-column is-warning"><p className="career-guide-card-label">Be cautious</p><h3>A misleading result</h3><ul>{warningSignals.map((signal) => <li key={signal}>{signal}</li>)}</ul></article>
        </div>
      </div></section>

      <section className="career-guide-chapter" data-chapter-kind="boundary" id="what-career-tests-cannot-decide"><div className="shell career-guide-section-grid">
        <header className="career-guide-section-heading"><p className="eyebrow">03 · Reality check</p><h2>What a career test cannot decide</h2><p>No questionnaire can see every condition shaping a real career decision.</p></header>
        <div className="career-guide-boundary">
          <p className="career-guide-boundary-lead">Your result still needs the context only you can provide:</p>
          <ul>{constraints.map((constraint) => <li className="career-guide-constraint" key={constraint}>{constraint}</li>)}</ul>
          <blockquote>A career test can organize patterns in your answers. It cannot guarantee satisfaction, income, hiring outcomes, or long-term success—and it should never be treated as a professional diagnosis.</blockquote>
        </div>
      </div></section>

      <section className="career-guide-chapter" data-chapter-kind="steps" id="how-to-use-results"><div className="shell career-guide-section-grid">
        <header className="career-guide-section-heading"><p className="eyebrow">04 · From result to evidence</p><h2>How to use a career test well</h2><p>Treat the result as a starting point for investigation—not a final verdict.</p></header>
        <ol className="career-guide-steps">{steps.map((step, index) => <li className="career-guide-step" key={step.title}><span>{String(index + 1).padStart(2, '0')}</span><div><h3>{step.title}</h3><p>{step.body}</p></div></li>)}</ol>
      </div></section>

      <section className="career-guide-report-preview" aria-labelledby="career-guide-report-heading"><div className="shell career-guide-preview-grid">
        <div className="career-guide-preview-copy"><p className="eyebrow">See the reasoning</p><h2 id="career-guide-report-heading">What you should expect from a useful career report</h2><p>A useful report should explain the reasoning behind each direction—not just give you a list of job titles.</p><div className="career-guide-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_report_preview' }} className="btn btn-primary" href="/report/sample">View the Sample Report</TrackedLink><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_report_preview' }} href="/test">Start My Free Test</TrackedLink></div></div>
        <div className="career-guide-report-card" aria-label="Sample report contents"><div className="career-guide-report-card-head"><span>Sample report</span><strong>From patterns to next steps</strong></div>{reportSignals.map((signal) => <article key={signal.title}><span>{signal.label}</span><div><h3>{signal.title}</h3><p>{signal.body}</p></div></article>)}</div>
      </div></section>

      <section className="career-guide-related" aria-labelledby="related-career-test-guides"><div className="shell"><p className="eyebrow">Continue exploring</p><h2 id="related-career-test-guides">Related career test guides</h2><div className="career-guide-related-grid">{related[0] ? <article className="career-guide-related-featured"><p className="career-guide-card-label">Recommended next</p><h3><Link href={`/resources/career-test/${related[0].slug}`}>{related[0].h1}</Link></h3><p>{related[0].description}</p></article> : null}<div className="career-guide-related-list">{related.slice(1).map((item) => <Link href={`/resources/career-test/${item.slug}`} key={item.slug}><span>Guide</span><strong>{item.h1}</strong><small>{item.description}</small></Link>)}</div></div><p className="career-guide-related-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_related' }} href="/report/sample">See a sample career report</TrackedLink> or <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_related' }} href="/test">take the free career test</TrackedLink>.</p></div></section>

      <FAQ items={guide.faq} title={`Questions about ${guide.h1.toLowerCase()}`} />
      <FAQSchema items={guide.faq} />

      <section className="career-guide-final-cta"><div className="shell career-guide-final-panel"><div><p className="eyebrow">Ready to explore?</p><h2>A career test should give you better questions—not a permanent label.</h2><p>Discover patterns in your interests, work style, values, and strengths, then decide which directions are worth investigating.</p></div><div className="career-guide-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_final' }} className="btn btn-primary" href="/test">Start the Free Career Test</TrackedLink><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_final_secondary' }} className="btn btn-secondary" href="/report/sample">Preview a Sample Report</TrackedLink></div></div></section>
    </main>;
  }

  return <main id="main">
    <ContentAnalytics contentType="career_test_guide" />
    <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>
    <section className="section"><div className="shell prose">
      <nav aria-label="Breadcrumb"><Link href="/">Free Career Test</Link> <span aria-hidden="true">/</span> <span>{guide.h1}</span></nav>
      <p className="eyebrow">{guide.eyebrow}</p>
      <h1>{guide.h1}</h1>
      <p className="page-intro">{guide.intro}</p>
      <div className="panel result-card" aria-labelledby="short-answer-heading"><h2 id="short-answer-heading">Short answer</h2><p>{guide.shortAnswer}</p></div>
      <p><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_primary' }} className="btn btn-primary" href="/test">Start the free career test</TrackedLink></p>
    </div></section>

    {guide.sections.map((section, index) => <section className="section" key={section.heading}><div className="shell prose"><p className="eyebrow">{String(index + 1).padStart(2, '0')}</p><h2>{section.heading}</h2>{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}{section.bullets ? <ul>{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul> : null}</div></section>)}

    <section className="section" aria-labelledby="related-career-test-guides"><div className="shell"><p className="eyebrow">Continue exploring</p><h2 id="related-career-test-guides">Related career test guides</h2><div className="grid3">{related.map((item) => <article className="panel result-card" key={item.slug}><h3><Link href={`/resources/career-test/${item.slug}`}>{item.h1}</Link></h3><p className="muted">{item.description}</p></article>)}</div><p><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_related' }} href="/report/sample">See a sample career report</TrackedLink> or <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_related' }} href="/test">take the free career test</TrackedLink>.</p></div></section>

    <FAQ items={guide.faq} title={`Questions about ${guide.h1.toLowerCase()}`} />
    <FAQSchema items={guide.faq} />
  </main>;
}
