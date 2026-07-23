import Link from 'next/link';
import type { ReactNode } from 'react';

const processSteps = [
  ['1', 'Take the assessment', 'Answer 40 focused questions about your interests, values, work style, and strengths.'],
  ['2', 'Review your signals', 'See your leading signals and starter career matches immediately for free.'],
  ['3', 'Choose your next step', 'Keep the free result or choose an optional one-time report for more detail.'],
] as const;

const framework = [
  ['01', 'Interests & Values', 'What naturally holds your attention and the outcomes that matter to you.'],
  ['02', 'Strengths', 'The practical patterns you use to solve problems and move work forward.'],
  ['03', 'Personality Signals', 'The pace, structure, and collaboration patterns that fit you best.'],
  ['04', 'AI-Era Preferences', 'Where changing tools may support your strengths and where learning may help.'],
] as const;

const sampleAnswers = [
  'Break it down logically',
  'Brainstorm creative alternatives',
  'Discuss it with a team',
  'Test a practical solution quickly',
] as const;

const plans = [
  {
    name: 'Free', price: '$0', note: 'No payment required',
    detail: '40-question result, leading signals, starter matches, and one anonymous basic ATS scan.',
    href: '/test', cta: 'Start Free', featured: false,
  },
  {
    name: 'Full Career Report', price: '$9.99', note: 'Tax included · one-time purchase',
    detail: 'Full fit rationale, expanded matches, watch-outs, roadmap, and five Career Coach questions per assessment.',
    href: '/report/sample', cta: 'View Sample', featured: true,
  },
  {
    name: 'Resume Direction Pack', price: '$19.99', note: 'Tax included · one-time purchase',
    detail: 'Everything in Full, plus 1 role/JD slot, 3 tailoring uses, 3 re-scans, and 5 exports total.',
    href: '/pricing', cta: 'See Pack Details', featured: false,
  },
] as const;

export function HomepageSections({ children }: { children?: ReactNode }) {
  return (
    <div className="public-v5-home-sections">
      <section id="how-it-works" className="section public-v5-process" aria-labelledby="process-title">
        <div className="shell">
          <p className="eyebrow">Three clear steps</p>
          <h2 id="process-title">How it works</h2>
          <div className="public-v5-step-grid">
            {processSteps.map(([number, title, description]) => (
              <article key={title}>
                <span aria-hidden="true">{number}</span>
                <div><h3>{title}</h3><p>{description}</p></div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section public-v5-framework" aria-labelledby="framework-title">
        <div className="shell">
          <p className="eyebrow">Four complementary signals</p>
          <h2 id="framework-title">What we analyze</h2>
          <div className="public-v5-framework-grid">
            {framework.map(([number, title, description]) => (
              <article key={title}>
                <span>{number}</span><h3>{title}</h3><p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section public-v5-example" aria-labelledby="example-title">
        <div className="shell public-v5-example-grid">
          <div>
            <p className="eyebrow">Sample assessment</p>
            <h2 id="example-title">Example question</h2>
            <p className="muted">Focused reflection becomes an explainable career signal—not a personality label or a prediction.</p>
            <Link className="text-link" href="/report/sample">Explore the sample report <span aria-hidden="true">→</span></Link>
          </div>
          <article className="public-v5-question-card" aria-label="Sample career test question">
            <p className="public-v5-preview-label">Sample question · preview only</p>
            <h3>When faced with a complex problem, you prefer to:</h3>
            <div className="public-v5-answer-list" aria-hidden="true">
              {sampleAnswers.map((answer, index) => <div data-testid="sample-answer" key={answer}><span>{String.fromCharCode(65 + index)}</span>{answer}</div>)}
            </div>
            <Link className="text-link" href="/test">Continue to the full assessment <span aria-hidden="true">→</span></Link>
          </article>
        </div>
      </section>

      <section className="section public-v5-home-pricing" aria-labelledby="home-pricing-title" data-testid="home-pricing">
        <div className="shell">
          <div className="public-v5-section-heading">
            <div><p className="eyebrow">Start free · decide later</p><h2 id="home-pricing-title">Transparent pricing</h2></div>
            <p>One-time digital purchases. No subscription or automatic renewal.</p>
          </div>
          <div className="public-v5-plan-grid">
            {plans.map((plan) => (
              <article className={plan.featured ? 'public-v5-plan public-v5-plan-featured' : 'public-v5-plan'} key={plan.name}>
                {plan.featured && <span className="public-v5-plan-badge">Most popular</span>}
                <div className="public-v5-plan-title"><h3>{plan.name}</h3><strong>{plan.price}</strong></div>
                <span className="public-v5-plan-note">{plan.note}</span>
                <p>{plan.detail}</p>
                <Link className={plan.featured ? 'btn btn-primary' : 'btn btn-secondary'} href={plan.href}>{plan.cta}</Link>
              </article>
            ))}
          </div>
          <div className="public-v5-pricing-foot"><span>Eligible Full purchases can add the Resume Direction Pack for $10 for the same user and assessment within 30 days.</span><Link href="/pricing">Compare report options</Link></div>
        </div>
      </section>

      {children}

      <section className="section public-v5-final" aria-labelledby="final-cta-title">
        <div className="shell">
          <h2 id="final-cta-title">Ready to explore a clearer direction?</h2>
          <p>Start with the free assessment. Decide later whether an optional report is useful.</p>
          <Link className="btn btn-primary" href="/test">Start the free test</Link>
        </div>
      </section>
    </div>
  );
}
