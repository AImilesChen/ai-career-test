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

const chooserSnapshot = [
  'Explain what it measures',
  'Connect answers to results',
  'Protect your data',
  'Avoid outcome guarantees',
  'Give practical next steps',
] as const;

const chooserDecisions = [
  { index: '01', title: 'Explore', body: 'Discover broad fields and new career directions.' },
  { index: '02', title: 'Confirm', body: 'Check whether a path fits your usual work preferences.' },
  { index: '03', title: 'Compare', body: 'Compare several realistic options without forcing one answer.' },
  { index: '04', title: 'Plan', body: 'Find a starting point for skill research and practical next steps.' },
] as const;

const chooserGoodSignals = [
  'A plain-language explanation of what is measured',
  'A visible connection between answers and suggested directions',
  'Fit reasons, trade-offs, and alternative paths',
  'Practical questions and next steps to investigate',
] as const;

const chooserWarningSignals = [
  'An unexplained label or mysterious score',
  'A single percentage presented as certainty',
  'One “perfect” job with no reasoning',
  'Guaranteed job fit, hiring, income, or success',
] as const;

const chooserPrivacyChecks = [
  { index: '01', title: 'Account', body: 'Know whether sign-up is required and why it is needed.', href: '/privacy', link: 'Review privacy details' },
  { index: '02', title: 'Data', body: 'Check what is collected, how long it is retained, and which analytics are optional.', href: '/privacy', link: 'Read the Privacy Policy' },
  { index: '03', title: 'Payment', body: 'Confirm what is genuinely free, when payment begins, and how refunds are handled.', href: '/pricing', link: 'Review free and paid options' },
  { index: '04', title: 'AI use', body: 'Read how AI is used before sharing a resume, identity details, or other sensitive information.', href: '/ai-policy', link: 'Read the AI Policy' },
] as const;

const chooserChecklist = [
  { title: 'Clear purpose and approximate completion time', body: 'You should know the task and time commitment before you begin.' },
  { title: 'Questions relevant to the stated method', body: 'The experience should match what the test says it measures.' },
  { title: 'Explainable matches rather than a black-box verdict', body: 'You need enough reasoning to judge and question each suggestion.' },
  { title: 'No guarantee of job fit, hiring, or income', body: 'Responsible guidance keeps uncertainty and personal context visible.' },
  { title: 'Useful free result and transparent optional pricing', body: 'The free value and any paid expansion should be clear in advance.' },
  { title: 'Concrete next steps for real-world investigation', body: 'A result should lead to research and evidence, not end the decision.' },
] as const;

const answerFramework = [
  { index: '01', title: 'Name the signal', body: 'Is the question asking about interest, ability, values, or usual behavior?' },
  { index: '02', title: 'Think across situations', body: 'Use your recurring pattern—not one exceptional day, project, or mood.' },
  { index: '03', title: 'Choose what is usually true', body: 'Answer as yourself rather than the person an employer might prefer.' },
  { index: '04', title: 'Use the closest fit', body: 'When two choices fit, pick the one that is true more often or matters more.' },
] as const;

const answerPrinciples = [
  {
    kind: 'usual-pattern',
    index: '01',
    title: 'Use your usual pattern as the reference',
    summary: 'Think across several recent settings. One unusually good project or stressful week should not define every answer.',
    good: 'Choose the response that describes you across most ordinary weeks and situations.',
    avoid: 'Answering only from your best day, worst day, or most recent experience.',
    example: '“I prefer starting new tasks to following an established routine.”',
    exampleAnswer: 'Compare several real situations, then choose the side that is true more often.',
  },
  {
    kind: 'separate-signals',
    index: '02',
    title: 'Separate skill, interest, and obligation',
    summary: 'You can be capable at work you do not enjoy, or interested in work you have not learned yet. Answer the signal the question actually names.',
    good: 'Rate enjoyment as enjoyment, ability as ability, values as values, and behavior as behavior.',
    avoid: 'Letting your current job duties answer every question for you.',
    example: '“I enjoy organizing detailed information.”',
    exampleAnswer: 'Answer whether you enjoy it—not whether your role requires it or whether you can do it well.',
  },
  {
    kind: 'drop-performance',
    index: '03',
    title: 'Avoid performing for an imaginary employer',
    summary: 'Ambitious, outgoing, analytical, and helpful are not automatically better answers. Opposite preferences can fit valuable careers.',
    good: 'Use the full scale whenever it accurately reflects your experience.',
    avoid: 'Choosing the most impressive-sounding option or hiding every preference in the middle.',
    example: '“I like persuading people to support an idea.”',
    exampleAnswer: 'Rate how true it is for you, not how employable the answer appears.',
  },
  {
    kind: 'pause-purposefully',
    index: '04',
    title: 'Pause only when it improves accuracy',
    summary: 'Read once, identify the signal, and answer naturally. Pause if fatigue makes you click automatically—not to reverse-engineer a result.',
    good: 'Review only responses that were clearly accidental or based on a misunderstood question.',
    avoid: 'Changing answers to force a preferred career match.',
    example: '“I prefer clear instructions before I begin.”',
    exampleAnswer: 'Use your normal working pattern; do not guess which response earns a particular result.',
  },
] as const;

const answerChecklist = [
  'My answers reflect my usual pattern, not one exceptional day.',
  'I separated ability, interest, values, and current job duties.',
  'I did not change answers to force a preferred career result.',
] as const;

const timeFactors = [
  { index: '01', title: 'Question format', body: 'Rating-scale questions are quicker to complete than open-ended writing or timed ability tasks.' },
  { index: '02', title: 'Assessment coverage', body: 'A broader test that combines interests, work style, values, and strengths usually needs more questions.' },
  { index: '03', title: 'Your reading pace', body: 'Language familiarity, accessibility needs, and the time you need to understand each prompt all affect pace.' },
  { index: '04', title: 'Interruptions', body: 'Notifications, context switching, and restarting after a pause can extend a short focused session.' },
] as const;

const timeSessionChecklist = [
  'Set aside 10 uninterrupted minutes.',
  'Silence avoidable notifications and close unrelated tabs.',
  'Answer from your usual experience; no resume is required.',
  'Use a natural pace instead of searching for a perfect response.',
] as const;

const interpretationSignals = [
  { index: '01', title: 'Interests', body: 'Activities and problems that repeatedly hold your attention.' },
  { index: '02', title: 'Work preferences', body: 'The pace, structure, environment, and collaboration style you prefer.' },
  { index: '03', title: 'Values', body: 'Priorities such as autonomy, stability, service, creativity, or achievement.' },
  { index: '04', title: 'Strengths and skills', body: 'Abilities you use now, plus evidence you may still need to build.' },
] as const;

const interpretationTriage = [
  { label: 'Agreement', title: 'It fits your experience', body: 'Identify the answer patterns and real examples that support it.' },
  { label: 'Surprise', title: 'It is unfamiliar but plausible', body: 'Check the reasoning before accepting or dismissing the direction.' },
  { label: 'Disagreement', title: 'It conflicts with your evidence', body: 'Look for a misunderstood question, role stereotype, missing context, or model limit.' },
] as const;

const interpretationCompare = [
  'Daily tasks and recurring responsibilities',
  'Work environment, pace, and collaboration',
  'Entry requirements and skills you already demonstrate',
  'Growth path and realistic next steps',
  'Location, pay, health, family, and other personal constraints',
] as const;

const afterTestStepKinds = ['review', 'shortlist', 'research', 'constraints', 'conversations', 'experiment', 'decision'] as const;

const afterTestInterviewQuestions = [
  'What does a normal week in this role actually look like?',
  'Which parts of the work are hardest for newcomers to understand?',
  'What evidence helps someone enter the field without the perfect background?',
  'What small task would give me a realistic preview of the work?',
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
    dateModified: ['how-to-answer-career-test-questions', 'how-long-does-a-career-test-take', 'how-to-interpret-career-test-results', 'what-to-do-after-a-career-test'].includes(guide.slug) ? '2026-08-17' : '2026-08-16',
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

  if (guide.slug === 'how-to-choose-a-career-test') {
    return <main id="main" className="career-guide-page-featured career-guide-page-chooser">
      <ContentAnalytics contentType="career_test_guide" />
      <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>

      <section className="career-guide-hero career-chooser-hero"><div className="shell career-guide-hero-grid">
        <div className="career-guide-hero-copy">
          <nav className="career-guide-breadcrumb" aria-label="Breadcrumb"><Link href="/">Free Career Test</Link><span aria-hidden="true">/</span><span>{guide.h1}</span></nav>
          <p className="eyebrow">{guide.eyebrow}</p>
          <h1>{guide.h1}</h1>
          <p className="page-intro">{guide.intro}</p>
          <div className="career-guide-actions">
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_primary' }} className="btn btn-primary" href="/test">Start the Free Career Test</TrackedLink>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_primary_secondary' }} className="btn btn-secondary" href="/report/sample">View a Sample Report</TrackedLink>
          </div>
        </div>
        <aside className="career-chooser-snapshot" aria-labelledby="career-chooser-snapshot-heading">
          <p className="career-guide-card-label">Decision snapshot</p>
          <h2 id="career-chooser-snapshot-heading">Five signs to look for</h2>
          <p>{guide.shortAnswer}</p>
          <ul>{chooserSnapshot.map((item) => <li key={item}>{item}</li>)}</ul>
        </aside>
      </div></section>

      <nav className="career-guide-toc" aria-label="On this page"><div className="shell">
        <strong>On this page</strong>
        <a href="#define-your-decision"><span>01</span>Define your decision</a>
        <a href="#check-the-method"><span>02</span>Check the method</a>
        <a href="#review-privacy"><span>03</span>Review privacy</a>
        <a href="#use-the-checklist"><span>04</span>Use the checklist</a>
      </div></nav>

      <section className="career-guide-chapter" data-chapter-kind="decision" id="define-your-decision"><div className="shell career-guide-section-grid">
        <header className="career-guide-section-heading"><p className="eyebrow">01 · Define the task</p><h2>Start with the decision you need to make</h2><p>{guide.sections[0].paragraphs[0]}</p></header>
        <div className="career-chooser-decision-layout">
          <div className="career-chooser-decisions">{chooserDecisions.map((item) => <article className="career-chooser-decision" key={item.title}><span aria-hidden="true">{item.index}</span><div><h3>{item.title}</h3><p>{item.body}</p></div></article>)}</div>
          <aside className="career-chooser-research-note"><p className="career-guide-card-label">Use direct research when</p><h3>A test is not the shortest path</h3><p>{guide.sections[0].paragraphs[1]}</p></aside>
        </div>
      </div></section>

      <section className="career-guide-chapter" data-chapter-kind="comparison" id="check-the-method"><div className="shell career-guide-section-grid">
        <header className="career-guide-section-heading"><p className="eyebrow">02 · Inspect the reasoning</p><h2>Check the method and result explanation</h2><p>{guide.sections[1].paragraphs[0]}</p></header>
        <div>
          <div className="career-guide-comparison">
            <article className="career-guide-comparison-column"><p className="career-guide-card-label">Good signs</p><h3>Look for reasoning you can follow</h3><ul>{chooserGoodSignals.map((signal) => <li key={signal}>{signal}</li>)}</ul></article>
            <article className="career-guide-comparison-column is-warning"><p className="career-guide-card-label">Warning signs</p><h3>Be cautious with certainty</h3><ul>{chooserWarningSignals.map((signal) => <li key={signal}>{signal}</li>)}</ul></article>
          </div>
          <div className="career-chooser-sample-link"><div><strong>See the result before you commit</strong><p>{guide.sections[1].paragraphs[1]}</p></div><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_method' }} href="/report/sample">Preview the Sample Report</TrackedLink></div>
        </div>
      </div></section>

      <section className="career-guide-chapter" data-chapter-kind="privacy" id="review-privacy"><div className="shell career-guide-section-grid">
        <header className="career-guide-section-heading"><p className="eyebrow">03 · Protect your boundaries</p><h2>Review privacy and commercial boundaries</h2><p>{guide.sections[2].paragraphs[0]}</p></header>
        <div>
          <div className="career-chooser-privacy">{chooserPrivacyChecks.map((item) => <article className="career-chooser-privacy-row" key={item.title}><span aria-hidden="true">{item.index}</span><div><h3>{item.title}</h3><p>{item.body}</p></div><Link href={item.href}>{item.link}</Link></article>)}</div>
          <p className="career-chooser-privacy-note">{guide.sections[2].paragraphs[1]} <Link href="/refund-policy">Refund Policy</Link></p>
        </div>
      </div></section>

      <section className="career-guide-chapter career-chooser-checklist-chapter" data-chapter-kind="checklist" id="use-the-checklist"><div className="shell career-guide-section-grid">
        <header className="career-guide-section-heading"><p className="eyebrow">04 · Make the call</p><h2>Use this quality checklist</h2><p>{guide.sections[3].paragraphs[0]}</p></header>
        <div className="career-chooser-checklist-panel"><p className="career-guide-card-label">Before you start</p><h3>Check these six things</h3><ol className="career-chooser-checklist">{chooserChecklist.map((item, index) => <li key={item.title}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{item.title}</strong><p>{item.body}</p></div></li>)}</ol><blockquote>If a test cannot explain what it measures, how it uses your data, or what you can do next, keep looking.</blockquote></div>
      </div></section>

      <section className="career-chooser-evidence" aria-labelledby="career-chooser-evidence-heading"><div className="shell"><div className="career-chooser-evidence-copy"><p className="eyebrow">Check the evidence</p><h2 id="career-chooser-evidence-heading">Verify before you decide</h2><p>Use the source pages—not marketing certainty—to check the method, data boundaries, result depth, and optional pricing.</p></div><div className="career-chooser-evidence-links"><Link href="/methodology"><span aria-hidden="true">01</span><strong>View the methodology</strong></Link><Link href="/privacy"><span aria-hidden="true">02</span><strong>Read the privacy policy</strong></Link><Link href="/report/sample"><span aria-hidden="true">03</span><strong>Preview the sample report</strong></Link><Link href="/pricing"><span aria-hidden="true">04</span><strong>Review free and paid options</strong></Link></div></div></section>

      <section className="career-guide-related" aria-labelledby="related-career-test-guides"><div className="shell"><p className="eyebrow">Continue exploring</p><h2 id="related-career-test-guides">Related career test guides</h2><div className="career-guide-related-grid">{related[0] ? <article className="career-guide-related-featured"><p className="career-guide-card-label">Best next read</p><h3><Link href={`/resources/career-test/${related[0].slug}`}>{related[0].h1}</Link></h3><p>{related[0].description}</p></article> : null}<div className="career-guide-related-list">{related.slice(1).map((item) => <Link href={`/resources/career-test/${item.slug}`} key={item.slug}><span>Guide</span><strong>{item.h1}</strong><small>{item.description}</small></Link>)}</div></div><p className="career-guide-related-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_related' }} href="/report/sample">See a sample career report</TrackedLink> or <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_related' }} href="/test">take the free career test</TrackedLink>.</p></div></section>

      <FAQ items={guide.faq} title={`Questions about ${guide.h1.toLowerCase()}`} />
      <FAQSchema items={guide.faq} />

      <section className="career-guide-final-cta"><div className="shell career-guide-final-panel"><div><p className="eyebrow">Keep the decision yours</p><h2>Choose a test that helps you act—not one that decides for you.</h2><p>Use the result as evidence for exploration, then compare it with real roles, constraints, and experience.</p></div><div className="career-guide-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_final' }} className="btn btn-primary" href="/test">Start the Free Career Test</TrackedLink><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_final_secondary' }} className="btn btn-secondary" href="/report/sample">View a Sample Report</TrackedLink></div></div></section>
    </main>;
  }

  if (guide.slug === 'how-to-answer-career-test-questions') {
    return <main id="main" className="career-guide-page-featured career-guide-page-answering">
      <ContentAnalytics contentType="career_test_guide" />
      <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>

      <section className="career-answer-hero"><div className="shell career-answer-hero-grid">
        <div className="career-answer-hero-copy">
          <nav className="career-guide-breadcrumb" aria-label="Breadcrumb"><Link href="/">Free Career Test</Link><span aria-hidden="true">/</span><span>Answering questions</span></nav>
          <p className="eyebrow">{guide.eyebrow}</p>
          <h1>{guide.h1}</h1>
          <p className="page-intro">{guide.intro}</p>
          <p className="career-answer-byline">Reviewed by the AI Career Test editorial team · Updated August 17, 2026 · <Link href="/methodology">Read our methodology</Link></p>
          <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_primary' }} className="btn btn-primary" href="/test">Start the Free Career Test</TrackedLink>
          <p className="career-answer-trust">Private by design · Evidence-led guidance</p>
        </div>
        <aside className="career-answer-short" aria-labelledby="career-answer-short-heading">
          <p className="career-guide-card-label">The principle to remember</p>
          <h2 id="career-answer-short-heading">Short answer</h2>
          <p>{guide.shortAnswer}</p>
        </aside>
      </div></section>

      <section className="career-answer-framework" aria-labelledby="career-answer-framework-heading"><div className="shell">
        <header><p className="eyebrow">A quick decision tool</p><h2 id="career-answer-framework-heading">The 60-second answer framework</h2><p>Use these four checks whenever a question feels ambiguous.</p></header>
        <ol>{answerFramework.map((item) => <li key={item.title}><span>{item.index}</span><div><h3>{item.title}</h3><p>{item.body}</p></div></li>)}</ol>
      </div></section>

      {answerPrinciples.map((item) => <section className="career-answer-principle" data-answer-kind={item.kind} id={`answer-${item.index}`} key={item.kind}><div className="shell career-answer-principle-grid">
        <header><p className="eyebrow">{item.index} · Answering principle</p><h2>{item.title}</h2><p>{item.summary}</p></header>
        <div className="career-answer-practice">
          <div className="career-answer-do-dont">
            <article className="career-answer-good"><p className="career-guide-card-label">Good answer</p><p>{item.good}</p></article>
            <article className="career-answer-avoid"><p className="career-guide-card-label">Avoid</p><p>{item.avoid}</p></article>
          </div>
          <article className="career-answer-example"><p className="career-guide-card-label">Example question</p><blockquote>{item.example}</blockquote><p>{item.exampleAnswer}</p></article>
        </div>
      </div></section>)}

      <section className="career-answer-decision"><div className="shell career-answer-decision-grid">
        <article><p className="eyebrow">A close call</p><h2>When two answers both fit</h2><p>Choose the answer that is true more often across your recent experience. If frequency is genuinely equal, choose the preference that matters more to you. One close choice does not define the complete result.</p></article>
        <article className="career-answer-submit"><p className="career-guide-card-label">Final accuracy check</p><h2>Before you submit</h2><ul>{answerChecklist.map((item) => <li key={item}>{item}</li>)}</ul></article>
      </div></section>

      <section className="career-answer-final"><div className="shell career-answer-final-grid"><div><p className="eyebrow">Answer without performing</p><h2>Ready to answer as yourself?</h2><p>Use your usual patterns, keep ability separate from enjoyment, and let the result reflect you—not an imaginary employer.</p></div><div className="career-guide-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_final' }} className="btn btn-primary" href="/test">Start the Free Career Test</TrackedLink><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_final_secondary' }} className="btn btn-secondary" href="/report/sample">See a Sample Report</TrackedLink></div></div></section>

      <section className="career-guide-related career-answer-related" aria-labelledby="related-career-test-guides"><div className="shell"><p className="eyebrow">Continue exploring</p><h2 id="related-career-test-guides">Related career test guides</h2><div className="career-guide-related-grid">{related[0] ? <article className="career-guide-related-featured"><p className="career-guide-card-label">Recommended next</p><h3><Link href={`/resources/career-test/${related[0].slug}`}>{related[0].h1}</Link></h3><p>{related[0].description}</p></article> : null}<div className="career-guide-related-list">{related.slice(1).map((item) => <Link href={`/resources/career-test/${item.slug}`} key={item.slug}><span>Guide</span><strong>{item.h1}</strong><small>{item.description}</small></Link>)}</div></div><div className="career-guide-actions career-answer-related-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_related' }} className="btn btn-secondary" href="/report/sample">See a Sample Report</TrackedLink><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_related' }} className="btn btn-primary" href="/test">Start the Free Career Test</TrackedLink></div></div></section>

      <FAQ items={guide.faq} title={`Questions about ${guide.h1.toLowerCase()}`} />
      <FAQSchema items={guide.faq} />
    </main>;
  }

  if (guide.slug === 'how-to-interpret-career-test-results') {
    return <main id="main" className="career-interpret-page">
      <ContentAnalytics contentType="career_test_guide" />
      <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>

      <section className="career-interpret-hero"><div className="shell career-interpret-hero-grid">
        <div className="career-interpret-hero-copy">
          <nav className="career-guide-breadcrumb" aria-label="Breadcrumb"><Link href="/">Free Career Test</Link><span aria-hidden="true">/</span><span>Interpreting results</span></nav>
          <p className="eyebrow">{guide.eyebrow}</p>
          <h1>{guide.h1}</h1>
          <p className="page-intro">{guide.intro}</p>
          <p className="career-interpret-byline">Reviewed by the AI Career Test editorial team · Updated August 17, 2026 · <Link href="/methodology">Read our methodology</Link></p>
          <div className="career-interpret-actions">
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_primary' }} className="btn btn-primary" href="/report/sample">Open the sample career report</TrackedLink>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_primary_secondary' }} className="btn btn-secondary" href="/test">Start the free career test</TrackedLink>
          </div>
        </div>
        <aside className="career-interpret-answer" aria-labelledby="career-interpret-answer-heading">
          <p className="career-guide-card-label">The principle to remember</p>
          <h2 id="career-interpret-answer-heading">Short answer</h2>
          <p>{guide.shortAnswer}</p>
          <p className="career-interpret-boundary">A result is a research starting point—not a prediction, diagnosis, or instruction.</p>
        </aside>
      </div></section>

      <section className="career-interpret-section" data-interpret-kind="signals" aria-labelledby="career-interpret-signals-heading"><div className="shell career-interpret-section-grid">
        <header><p className="eyebrow">01 · Read the profile first</p><h2 id="career-interpret-signals-heading">Start with the underlying signals</h2><p>Look for patterns that recur across the profile before focusing on the ranked career list. Notice tensions too: autonomy can matter alongside stability, and creativity can coexist with a preference for structure.</p></header>
        <div className="career-interpret-signals">{interpretationSignals.map((signal) => <article className="career-interpret-signal" key={signal.title}><span aria-hidden="true">{signal.index}</span><div><h3>{signal.title}</h3><p>{signal.body}</p></div></article>)}</div>
      </div></section>

      <section className="career-interpret-section career-interpret-score" data-interpret-kind="score-boundary" aria-labelledby="career-interpret-score-heading"><div className="shell career-interpret-section-grid">
        <header><p className="eyebrow">02 · Read the reasoning</p><h2 id="career-interpret-score-heading">A match percentage is not a probability</h2><p>A percentage is a tool-specific comparison—not a universal chance of success, satisfaction, hiring, or income. Read which answer patterns produced the match and what still needs checking.</p></header>
        <div className="career-interpret-score-card"><p className="career-guide-card-label">Do not stop at the ranking</p><h3>Compare nearby directions on substance</h3><p>Small differences between adjacent matches rarely settle a decision. A career title can also contain very different jobs, teams, and working conditions.</p><Link href="/report/sample">See how the sample report explains fit <span aria-hidden="true">→</span></Link></div>
      </div></section>

      <section className="career-interpret-section" data-interpret-kind="triage" aria-labelledby="career-interpret-triage-heading"><div className="shell career-interpret-section-grid">
        <header><p className="eyebrow">03 · Test your reaction</p><h2 id="career-interpret-triage-heading">Separate agreement, surprise, and disagreement</h2><p>You do not need to accept every suggestion. Each reaction creates a different research question and helps expose missing context.</p></header>
        <div className="career-interpret-triage">{interpretationTriage.map((item) => <article key={item.label}><p className="career-guide-card-label">{item.label}</p><h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
      </div></section>

      <section className="career-interpret-section career-interpret-research" data-interpret-kind="research" aria-labelledby="career-interpret-research-heading"><div className="shell career-interpret-section-grid">
        <header><p className="eyebrow">04 · Move from result to evidence</p><h2 id="career-interpret-research-heading">Compare two or three directions</h2><p>Shortlist a few plausible options rather than researching every match. Real role evidence should eventually carry more weight than the original ranking.</p></header>
        <div><ul className="career-interpret-compare">{interpretationCompare.map((item) => <li key={item}>{item}</li>)}</ul><p className="career-interpret-research-note">Then take one low-risk step: read current role profiles, speak with someone familiar with the work, or try a small task or project.</p></div>
      </div></section>

      <section className="career-interpret-conversion" aria-labelledby="career-interpret-conversion-heading"><div className="shell career-interpret-conversion-panel"><div><p className="eyebrow">Use a real example</p><h2 id="career-interpret-conversion-heading">Put this framework into practice</h2><p>Open the fictional sample report and trace its interests, work preferences, fit reasoning, trade-offs, and next steps.</p></div><div className="career-interpret-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_final' }} className="btn btn-primary" href="/report/sample">Review a sample career report</TrackedLink><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_final_secondary' }} className="btn btn-secondary" href="/test">Take the free career test</TrackedLink></div></div></section>

      <section className="career-guide-related career-interpret-related" aria-labelledby="related-career-test-guides"><div className="shell"><p className="eyebrow">Continue exploring</p><h2 id="related-career-test-guides">Related career test guides</h2><div className="career-guide-related-grid">{related[0] ? <article className="career-guide-related-featured"><p className="career-guide-card-label">Recommended next</p><h3><Link href={`/resources/career-test/${related[0].slug}`}>{related[0].h1}</Link></h3><p>{related[0].description}</p></article> : null}<div className="career-guide-related-list">{related.slice(1).map((item) => <Link href={`/resources/career-test/${item.slug}`} key={item.slug}><span>Guide</span><strong>{item.h1}</strong><small>{item.description}</small><b aria-hidden="true">Read guide →</b></Link>)}</div></div></div></section>

      <FAQ items={guide.faq} title="Questions about interpreting career test results" />
      <FAQSchema items={guide.faq} />
    </main>;
  }

  if (guide.slug === 'what-to-do-after-a-career-test') {
    return <main id="main" className="career-after-page">
      <ContentAnalytics contentType="career_test_guide" />
      <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>

      <section className="career-after-hero"><div className="shell career-after-hero-grid">
        <div className="career-after-hero-copy">
          <nav className="career-guide-breadcrumb" aria-label="Breadcrumb"><Link href="/">Free Career Test</Link><span aria-hidden="true">/</span><span>After the test</span></nav>
          <p className="eyebrow">{guide.eyebrow}</p>
          <h1>{guide.h1}</h1>
          <p className="page-intro">{guide.intro}</p>
          <p className="career-after-byline">By AI Career Test · Updated August 17, 2026 · <Link href="/methodology">Methodology</Link></p>
          <div className="career-after-actions">
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_primary' }} className="btn btn-primary" href="/report/sample">See a sample career report</TrackedLink>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_primary_secondary' }} className="btn btn-secondary" href="/test">Start the free career test</TrackedLink>
          </div>
        </div>
        <aside className="career-after-plan" aria-labelledby="career-after-plan-heading">
          <p className="career-guide-card-label">From result to evidence</p>
          <h2 id="career-after-plan-heading">Your seven-step action plan</h2>
          <ol>{guide.sections.map((step, index) => <li key={step.heading}><span>{String(index + 1).padStart(2, '0')}</span>{step.heading}</li>)}</ol>
        </aside>
      </div></section>

      {guide.sections.slice(0, 4).map((step, index) => <section className="career-after-step" data-after-kind={afterTestStepKinds[index]} key={step.heading}><div className="shell career-after-step-grid">
        <header><p className="eyebrow">{String(index + 1).padStart(2, '0')} · Build the evidence</p><h2>{step.heading}</h2></header>
        <div className="career-after-step-copy"><p>{step.paragraphs[0]}</p><p className="career-after-output">{step.paragraphs[1]}</p></div>
      </div></section>)}

      <section className="career-after-tool" aria-labelledby="career-after-tool-heading"><div className="shell career-after-tool-grid">
        <div className="career-after-table-wrap">
          <p className="eyebrow">A working template</p>
          <h2 id="career-after-tool-heading">Career shortlist comparison</h2>
          <p>Copy this structure into your notes and replace assumptions with evidence as you research.</p>
          <div className="career-after-table-scroll"><table>
            <thead><tr><th scope="col">Direction</th><th scope="col">Evidence to collect</th><th scope="col">Constraint to check</th><th scope="col">Next experiment</th></tr></thead>
            <tbody>{['Option 1', 'Option 2', 'Option 3'].map((option) => <tr key={option}><th scope="row">{option}</th><td>Daily work and entry path</td><td>Pay, place, time, or access</td><td>One realistic small task</td></tr>)}</tbody>
          </table></div>
        </div>
        <aside className="career-after-questions">
          <p className="career-guide-card-label">For an informed conversation</p>
          <h3>Copy these interview questions</h3>
          <ul>{afterTestInterviewQuestions.map((question) => <li key={question}>{question}</li>)}</ul>
        </aside>
      </div></section>

      {guide.sections.slice(4).map((step, index) => <section className="career-after-step" data-after-kind={afterTestStepKinds[index + 4]} key={step.heading}><div className="shell career-after-step-grid">
        <header><p className="eyebrow">{String(index + 5).padStart(2, '0')} · Build the evidence</p><h2>{step.heading}</h2></header>
        <div className="career-after-step-copy"><p>{step.paragraphs[0]}</p><p className="career-after-output">{step.paragraphs[1]}</p></div>
      </div></section>)}

      <section className="career-after-conversion" aria-labelledby="career-after-conversion-heading"><div className="shell career-after-conversion-panel">
        <div><p className="eyebrow">Choose one bounded next move</p><h2 id="career-after-conversion-heading">Turn one direction into your next experiment</h2><p>Use a sample report to trace the fit reasons, then choose one real task or conversation that can strengthen or weaken the direction.</p></div>
        <div className="career-after-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_final' }} className="btn btn-primary" href="/report/sample">Review a sample career report</TrackedLink><Link className="btn btn-secondary" href="/resources/career-test/how-to-interpret-career-test-results">Interpret your results first</Link></div>
      </div></section>

      <section className="career-guide-related career-after-related" aria-labelledby="related-career-test-guides"><div className="shell"><p className="eyebrow">Continue exploring</p><h2 id="related-career-test-guides">Related career test guides</h2><div className="career-guide-related-grid">{related[0] ? <article className="career-guide-related-featured"><p className="career-guide-card-label">Recommended next</p><h3><Link href={`/resources/career-test/${related[0].slug}`}>{related[0].h1}</Link></h3><p>{related[0].description}</p></article> : null}<div className="career-guide-related-list">{related.slice(1).map((item) => <Link href={`/resources/career-test/${item.slug}`} key={item.slug}><span>Guide</span><strong>{item.h1}</strong><small>{item.description}</small></Link>)}</div></div></div></section>

      <FAQ items={guide.faq} title="Questions about what to do after a career test" />
      <FAQSchema items={guide.faq} />
    </main>;
  }

  if (guide.slug === 'how-long-does-a-career-test-take') {
    return <main id="main" className="career-time-page">
      <ContentAnalytics contentType="career_test_guide" />
      <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>

      <section className="career-time-hero"><div className="shell career-time-hero-grid">
        <div className="career-time-hero-copy">
          <nav className="career-guide-breadcrumb" aria-label="Breadcrumb"><Link href="/">Free Career Test</Link><span aria-hidden="true">/</span><span>Test duration</span></nav>
          <p className="eyebrow">{guide.eyebrow}</p>
          <h1>{guide.h1}</h1>
          <p className="page-intro">{guide.intro}</p>
          <p className="career-time-byline">Reviewed by the AI Career Test editorial team · Updated August 17, 2026 · <Link href="/methodology">Read our methodology</Link></p>
          <div className="career-time-actions">
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_primary' }} className="btn btn-primary" href="/test">Start the free career test</TrackedLink>
            <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_primary_secondary' }} href="/report/sample">See a sample career report</TrackedLink>
          </div>
        </div>
        <aside className="career-time-answer" aria-labelledby="career-time-answer-heading">
          <p className="career-guide-card-label">Plan your session</p>
          <h2 id="career-time-answer-heading">Short answer</h2>
          <p>{guide.shortAnswer}</p>
          <dl><div><dt>Assessment</dt><dd>40 questions</dd></div><div><dt>Typical time</dt><dd>About 10 minutes</dd></div><div><dt>Best setup</dt><dd>One focused sitting</dd></div></dl>
        </aside>
      </div></section>

      <section className="career-time-section" aria-labelledby="career-time-factors-heading"><div className="shell career-time-section-grid">
        <header><p className="eyebrow">What changes the estimate</p><h2 id="career-time-factors-heading">Why completion times differ</h2><p>Format, coverage, reading pace, accessibility needs, and interruptions all affect the estimate. Pace alone does not make a result better or worse.</p></header>
        <div className="career-time-factors">{timeFactors.map((factor) => <article className="career-time-factor" key={factor.title}><span aria-hidden="true">{factor.index}</span><div><h3>{factor.title}</h3><p>{factor.body}</p></div></article>)}</div>
      </div></section>

      <section className="career-time-section career-time-section-tint" aria-labelledby="career-time-plan-heading"><div className="shell career-time-section-grid">
        <header><p className="eyebrow">Before you begin</p><h2 id="career-time-plan-heading">Plan a focused 10-minute session</h2><p>A quiet session is more useful than squeezing the test between other tasks.</p></header>
        <ul className="career-time-checklist">{timeSessionChecklist.map((item) => <li key={item}>{item}</li>)}</ul>
      </div></section>

      <section className="career-time-section" aria-labelledby="career-time-pause-heading"><div className="shell career-time-section-grid">
        <header><p className="eyebrow">Protect answer quality</p><h2 id="career-time-pause-heading">Know when to pause or continue</h2><p>A steady pace is useful; rushed or automatic clicking is not.</p></header>
        <div className="career-time-pause-grid"><article><p className="career-guide-card-label">Keep going when</p><h3>Your answers still feel deliberate</h3><p>Continue at a natural pace while you can consider each item without searching for a perfect response.</p></article><article className="is-caution"><p className="career-guide-card-label">Pause when</p><h3>Accuracy starts to drop</h3><p>Pause if you start clicking randomly or repeatedly misunderstand questions. If saving is unclear, take a brief desk break without closing the page.</p></article></div>
      </div></section>

      <section className="career-time-section career-time-quality" aria-labelledby="career-time-quality-heading"><div className="shell career-time-section-grid">
        <header><p className="eyebrow">Quality check</p><h2 id="career-time-quality-heading">Length is not a quality score</h2><p>More questions can improve coverage, but repetition and vague wording do not automatically improve a result.</p></header>
        <div className="career-time-quality-copy"><p>Judge whether the questions match the promised framework and whether the result explains its reasoning and next steps.</p><p>Review the <Link href="/methodology">methodology</Link> and <Link href="/report/sample">sample report</Link> before deciding whether the guidance is useful.</p></div>
      </div></section>

      <section className="career-time-conversion" aria-labelledby="career-time-conversion-heading"><div className="shell career-time-conversion-panel"><div><p className="eyebrow">Start when you are ready</p><h2 id="career-time-conversion-heading">Ready when you have 10 focused minutes?</h2><p>Answer 40 focused questions at a natural pace, then review the patterns and career directions in your result.</p></div><div className="career-time-actions"><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_final' }} className="btn btn-primary" href="/test">Start the free career test</TrackedLink><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_final_secondary' }} className="btn btn-secondary" href="/report/sample">See a sample career report</TrackedLink></div></div></section>

      <section className="career-guide-related career-time-related" aria-labelledby="related-career-test-guides"><div className="shell"><p className="eyebrow">Continue exploring</p><h2 id="related-career-test-guides">Related career test guides</h2><div className="career-guide-related-grid">{related[0] ? <article className="career-guide-related-featured"><p className="career-guide-card-label">Recommended next</p><h3><Link href={`/resources/career-test/${related[0].slug}`}>{related[0].h1}</Link></h3><p>{related[0].description}</p></article> : null}<div className="career-guide-related-list">{related.slice(1).map((item) => <Link href={`/resources/career-test/${item.slug}`} key={item.slug}><span>Guide</span><strong>{item.h1}</strong><small>{item.description}</small></Link>)}</div></div></div></section>

      <FAQ items={guide.faq} title="Career test timing FAQs" />
      <FAQSchema items={guide.faq} />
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
