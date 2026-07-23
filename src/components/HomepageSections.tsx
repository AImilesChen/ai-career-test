import Link from 'next/link';
import type { ReactNode } from 'react';

const stats = [
  ['40', 'focused questions'],
  ['4', 'career-fit signals'],
  ['10 min', 'typical completion time'],
  ['1', 'practical next-step roadmap'],
] as const;

const sampleAnswers = [
  'Clarifying the problem and finding a pattern',
  'Bringing people together around a shared goal',
  'Testing a practical solution quickly',
  'Exploring an original direction others may miss',
] as const;

const processSteps = [
  ['01', 'Answer focused questions', 'Reflect on interests, work style, values, skills, and AI readiness.'],
  ['02', 'See your strongest signals', 'Get a clear summary of the patterns shaping your career fit.'],
  ['03', 'Explore directions worth testing', 'Compare career matches and take practical next steps.'],
] as const;

const framework = [
  ['01 / Interests', 'Career interests', 'The work environments and problems that naturally hold your attention.'],
  ['02 / Style', 'How you work', 'The pace, structure, collaboration, and decision patterns that fit you best.'],
  ['03 / Values', 'What matters', 'The tradeoffs you make around stability, autonomy, growth, income, and impact.'],
  ['04 / Readiness', 'AI-era skills', 'Where changing tools can support your strengths and where learning may help.'],
] as const;

const fitSignals = [
  ['Interests', 88],
  ['Work style', 82],
  ['Values', 79],
  ['AI readiness', 85],
] as const;

const plans = [
  {
    name: 'Free',
    price: '$0.00',
    note: 'No payment required',
    detail: 'Complete the test and see your leading signals and starter career matches.',
  },
  {
    name: 'Full Career Report',
    price: '$9.99',
    note: 'Tax included · one-time purchase',
    detail: 'See the full fit rationale, watch-outs, skill gaps, and exploration roadmap.',
  },
  {
    name: 'Resume Direction Pack',
    price: '$19.99',
    note: 'Tax included · one-time purchase',
    detail: 'Add resume positioning themes and role-specific direction to the full report.',
  },
] as const;

const audiences = [
  ['Career changers', 'Compare realistic directions before making a major move.'],
  ['Adults feeling stuck', 'Name the work conditions and values that matter most now.'],
  ['Students choosing a path', 'Turn broad interests into directions worth investigating.'],
  ['Workers adapting to AI', 'See where changing tools may strengthen—not define—your path.'],
] as const;

export function HomepageSections({ children }: { children?: ReactNode }) {
  return (
    <>
      <section className="signal-stats-section" aria-label="Career test overview">
        <div className="shell signal-stats" data-testid="signal-stats">
          {stats.map(([value, label]) => (
            <div className="signal-stat" key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="section process-section" aria-labelledby="process-title">
        <div className="shell">
          <p className="eyebrow">A focused process</p>
          <h2 id="process-title">How the career test works</h2>
          <div className="process-steps">
            {processSteps.map(([number, title, description]) => (
              <article key={title}>
                <span>{number}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section framework-section" aria-labelledby="framework-title">
        <div className="shell">
          <div className="section-heading-row">
            <div>
              <p className="eyebrow">The signal framework</p>
              <h2 id="framework-title">More than a personality label.</h2>
            </div>
            <p className="muted section-intro">Four complementary signals help explain both the direction and the reasoning behind it.</p>
          </div>
          <div className="framework-grid">
            {framework.map(([label, title, description]) => (
              <article key={title}>
                <span className="eyebrow">{label}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section product-proof" aria-labelledby="product-proof-title">
        <div className="shell">
          <div className="section-heading-row">
            <div>
              <p className="eyebrow">See the experience</p>
              <h2 id="product-proof-title">One clear question at a time.</h2>
            </div>
            <p className="muted section-intro">
              The assessment turns focused reflection into an explainable career signal—not a personality label or a prediction.
            </p>
          </div>

          <div className="product-proof-grid">
            <article className="assessment-preview" aria-label="Sample career test question">
              <div className="preview-meta">
                <span>Sample question · preview only</span>
                <span>18 / 40</span>
              </div>
              <div className="preview-progress" aria-hidden="true"><span /></div>
              <h3>When an unfamiliar work problem appears, what feels most energizing?</h3>
              <div className="sample-answers" aria-hidden="true">
                {sampleAnswers.map((answer, index) => (
                  <div className="sample-answer" data-testid="sample-answer" key={answer}>
                    <span>{String.fromCharCode(65 + index)}</span>
                    <p>{answer}</p>
                  </div>
                ))}
              </div>
              <Link className="text-link" href="/test">Continue to the full assessment <span aria-hidden="true">→</span></Link>
            </article>

            <article className="report-preview" aria-label="Illustrative career report preview">
              <div className="preview-meta">
                <span>Illustrative result</span>
                <span>Career signal</span>
              </div>
              <div className="report-score-row">
                <div className="report-score" aria-label="Illustrative Career Direction Score 84 out of 100">
                  <span>Career Direction Score</span>
                  <strong>84</strong>
                  <small>out of 100</small>
                </div>
                <div>
                  <p className="eyebrow">Leading direction</p>
                  <h3>Research-led product work</h3>
                  <p className="muted">A direction to investigate, supported by your strongest signals.</p>
                </div>
              </div>
              <div className="fit-signal-list">
                {fitSignals.map(([label, value]) => (
                  <div className="fit-signal" key={label}>
                    <div><span>{label}</span><strong>{value}%</strong></div>
                    <span className="fit-track" aria-hidden="true"><span style={{ width: `${value}%` }} /></span>
                  </div>
                ))}
              </div>
              <div className="report-content-list" aria-label="Report content preview">
                <span>Why this path fits</span>
                <span>Skill gaps to explore</span>
                <span>AI readiness notes</span>
                <span>30 / 60 / 90-day roadmap</span>
              </div>
              <Link className="text-link" href="/report/sample">Explore the sample report <span aria-hidden="true">→</span></Link>
            </article>
          </div>
        </div>
      </section>

      <section className="section outcomes-section" aria-labelledby="outcomes-title">
        <div className="shell">
          <p className="eyebrow">From signal to next step</p>
          <h2 id="outcomes-title">See the reasoning—not just a score.</h2>
          <div className="outcome-steps">
            <article>
              <span>01</span>
              <h3>Basic direction</h3>
              <p>Start with your leading signals and career matches without paying.</p>
            </article>
            <article>
              <span>02</span>
              <h3>Explain the fit</h3>
              <p>Review why a direction fits across interests, work style, values, and readiness.</p>
            </article>
            <article>
              <span>03</span>
              <h3>Test the next step</h3>
              <p>Use a 30 / 60 / 90-day roadmap to investigate the direction in the real world.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="section home-pricing" aria-labelledby="home-pricing-title" data-testid="home-pricing">
        <div className="shell">
          <div className="section-heading-row">
            <div>
              <p className="eyebrow">Start free · decide later</p>
              <h2 id="home-pricing-title">Choose depth only when it helps.</h2>
            </div>
            <p className="muted section-intro">Complete the same 40-question test first. Paid digital reports are optional one-time purchases.</p>
          </div>
          <div className="home-plan-grid">
            {plans.map((plan, index) => (
              <article className={`home-plan ${index === 1 ? 'home-plan-featured' : ''}`} key={plan.name}>
                <span className="eyebrow">{index === 0 ? 'Begin here' : 'Optional depth'}</span>
                <h3>{plan.name}</h3>
                <strong className="home-plan-price">{plan.price}</strong>
                <span className="home-plan-note">{plan.note}</span>
                <p>{plan.detail}</p>
              </article>
            ))}
          </div>
          <div className="pricing-action-row">
            <Link className="btn btn-primary" href="/pricing">Compare report options</Link>
            <span className="muted">Clear prices before checkout.</span>
          </div>
        </div>
      </section>

      <section className="section audience-section" aria-labelledby="audience-title">
        <div className="shell audience-layout">
          <div>
            <p className="eyebrow">Built for real transitions</p>
            <h2 id="audience-title">Useful when the next move is not obvious.</h2>
            <p className="muted">Use the result as a starting point for exploration, not as professional assessment or career advice.</p>
          </div>
          <div className="audience-list">
            {audiences.map(([title, description]) => (
              <article key={title}>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section resume-home-module" aria-labelledby="resume-home-title">
        <div className="shell resume-home-grid">
          <div>
            <p className="eyebrow">Evidence-led resume direction</p>
            <h2 id="resume-home-title">Check what your resume can actually support.</h2>
            <p className="muted section-intro">Run one anonymous private scan, add an optional job description, and review a four-state Evidence Map before considering any rewrite.</p>
            <div className="resume-actions"><Link className="btn btn-primary" href="/ats-resume-checker">Check your resume</Link><Link className="btn btn-secondary" href="/pricing">See Pack limits</Link></div>
          </div>
          <div className="resume-home-evidence" aria-label="Evidence Map preview">
            <span><i className="evidence-dot supported"/>Supported <strong>Source facts found</strong></span>
            <span><i className="evidence-dot wording"/>Missing wording <strong>May rephrase existing evidence</strong></span>
            <span><i className="evidence-dot missing"/>Missing evidence <strong>Never invent a claim</strong></span>
            <span><i className="evidence-dot ambiguous"/>Ambiguous <strong>Needs your review</strong></span>
          </div>
        </div>
      </section>

      {children}

      <section className="section final-cta-section" aria-labelledby="final-cta-title">
        <div className="shell final-cta-panel">
          <div>
            <p className="eyebrow">Your next step can be small</p>
            <h2 id="final-cta-title">Ready to explore a clearer direction?</h2>
            <p>Start with focused questions. Keep the basic result free. Decide later whether you need a deeper report.</p>
          </div>
          <div className="final-cta-actions">
            <Link className="btn btn-primary" href="/test">Start the free test</Link>
            <span>About 10 minutes · No account needed to begin</span>
          </div>
        </div>
      </section>
    </>
  );
}
