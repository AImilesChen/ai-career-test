import type { CSSProperties, ReactNode } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { SampleReportNavigation } from './SampleReportNavigation';
import {
  sampleCareerMatches,
  sampleDimensionGroups,
  sampleReportSections,
  sampleRoadmap,
  sampleWorksheets,
} from '@/lib/sample-report';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { articlePageSchema, serializeStructuredData } from '@/lib/structured-data';

export const metadata: Metadata = publicPageMetadata({
  title: 'Sample Complete Career Report',
  description: 'Read a complete illustrative career report with interests, work style, values, skills, five career matches, and a 30/60/90-day roadmap.',
  path: '/report/sample',
  image: 'career',
  withBrand: true,
});

function MetricBars({ items }: { items: ReadonlyArray<{ label: string; score: number; note?: string }> }) {
  return <div className="sample-report-metrics">
    {items.map((item) => <div className="sample-report-metric" key={item.label}>
      <div className="sample-report-metric-heading"><strong>{item.label}</strong><span>{item.score}/100</span></div>
      <span className="sample-report-track" aria-label={`${item.label}: ${item.score} out of 100`}>
        <span style={{ '--sample-score': `${item.score}%` } as CSSProperties} />
      </span>
      {'note' in item && item.note && <p>{item.note}</p>}
    </div>)}
  </div>;
}

function ReportSection({ index, id, title, children, className = '' }: {
  index: number;
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return <section id={id} tabIndex={-1} className={`sample-report-section ${className}`} data-sample-report-section>
    <div className="sample-report-section-heading">
      <span>{String(index).padStart(2, '0')}</span>
      <h2>{title}</h2>
    </div>
    <div className="sample-report-section-body">{children}</div>
  </section>;
}

export default function SampleReportPage() {
  const schema = articlePageSchema({
    type: 'Report',
    headline: 'Sample Complete Career Report',
    description: 'A complete illustrative career report with interests, work style, values, skills, five career matches, and a 30/60/90-day roadmap.',
    path: '/report/sample',
  });
  return <main id="main" className="sample-report-page">
    <script type="application/ld+json">{serializeStructuredData(schema)}</script>
    <section className="sample-report-hero">
      <div className="shell sample-report-hero-grid">
        <div>
          <p className="eyebrow">Complete report sample · Illustrative data</p>
          <h1>Sample Complete Career Report</h1>
          <p className="sample-report-profile">Creative Systems Explorer</p>
          <p className="sample-report-lead">See how a paid report connects aggregate assessment signals to career hypotheses, practical trade-offs, validation experiments, and a measurable action plan.</p>
          <div className="sample-report-actions">
            <Link className="btn btn-primary" href="/test">Start Free Career Test</Link>
            <a className="btn btn-secondary" href="/sample-career-report.pdf" target="_blank" rel="noreferrer">View Sample PDF</a>
          </div>
          <p className="sample-report-disclosure">This fictional profile contains no personal data. Your result will differ and should be tested against your circumstances and real-world evidence.</p>
        </div>
        <aside className="sample-report-cover panel" aria-label="What the complete report includes">
          <span className="sample-report-stamp">Sample · Illustrative data</span>
          <p className="eyebrow">Included in this preview</p>
          <strong>10 report sections</strong>
          <ul>
            <li>Five evidence-linked career matches</li>
            <li>Skills, AI readiness, risks, and leverage</li>
            <li>30/60/90-day decision roadmap</li>
            <li>Resume, interview, and worksheet themes</li>
          </ul>
          <span className="sample-report-page-count">10+ page PDF delivery format</span>
        </aside>
      </div>
    </section>

    <section className="section sample-report-reader-section">
      <div className="shell sample-report-reader">
        <SampleReportNavigation sections={sampleReportSections} />

        <article className="sample-report-document" aria-label="Illustrative complete career report">
          <ReportSection index={1} {...sampleReportSections[0]}>
            <div className="sample-report-callout">
              <strong>Working hypothesis</strong>
              <p>This profile is most engaged when research, creative problem solving, and clear communication come together. Product design, customer research, learning design, content strategy, and service design are credible directions to investigate—not fixed prescriptions.</p>
            </div>
            <div className="sample-report-summary-grid">
              <div><strong>Likely strengths</strong><p>Finding patterns, reframing unclear problems, explaining complexity, and improving ideas through feedback.</p></div>
              <div><strong>Environment to test</strong><p>Collaborative work with autonomy, visible user impact, learning, and enough structure to move from insight to delivery.</p></div>
              <div><strong>Main uncertainty</strong><p>Whether the profile prefers hands-on creation, deep research, teaching, or cross-service coordination in daily work.</p></div>
              <div><strong>Important limit</strong><p>This aggregate assessment does not know qualifications, finances, health, location, or the actual labor market.</p></div>
            </div>
          </ReportSection>

          <ReportSection index={2} {...sampleReportSections[1]}>
            <p className="sample-report-intro">Interest scores indicate preferred task patterns, not ability or guaranteed satisfaction. Investigative, artistic, and social signals form the strongest combination in this sample.</p>
            <MetricBars items={sampleDimensionGroups.interests} />
            <p className="sample-report-note"><strong>Validate it:</strong> Compare how much research, creation, and direct interaction each target role actually contains during a normal week.</p>
          </ReportSection>

          <ReportSection index={3} {...sampleReportSections[2]}>
            <p className="sample-report-intro">The sample suggests an exploratory, considerate work style with enough organization to carry ideas into delivery. Feedback cadence and decision clarity may matter more than a specific industry label.</p>
            <MetricBars items={sampleDimensionGroups.personality} />
            <div className="sample-report-two-column">
              <div><strong>May support</strong><p>Discovery work, facilitation, iterative projects, synthesis, and communicating a recommendation.</p></div>
              <div><strong>Watch for</strong><p>Roles where constant context switching or unclear ownership prevents thoughtful work from becoming a finished outcome.</p></div>
            </div>
          </ReportSection>

          <ReportSection index={4} {...sampleReportSections[3]}>
            <p className="sample-report-intro">Values describe what makes work feel worthwhile. Growth, autonomy, and visible impact are stronger than a preference for maximum predictability in this fictional profile.</p>
            <MetricBars items={sampleDimensionGroups.values} />
            <p className="sample-report-note"><strong>Potential tension:</strong> High autonomy can conflict with the stakeholder review and operational constraints present in many design and research roles.</p>
          </ReportSection>

          <ReportSection index={5} {...sampleReportSections[4]}>
            <div className="sample-report-skill-layout">
              <div><h3>Practical strengths</h3><MetricBars items={sampleDimensionGroups.skills} /></div>
              <div><h3>AI readiness signals</h3><MetricBars items={sampleDimensionGroups.ai} /></div>
            </div>
            <p className="sample-report-note"><strong>Interpret carefully:</strong> These scores reflect assessment responses. Portfolio evidence, work samples, and observed performance are needed before treating a skill as job-ready.</p>
          </ReportSection>

          <ReportSection index={6} {...sampleReportSections[5]} className="sample-report-matches-section">
            <p className="sample-report-intro">Match scores organize hypotheses from the available signals. They do not rank job quality, predict hiring, or replace research into daily work and entry requirements.</p>
            <div className="sample-career-match-list">
              {sampleCareerMatches.map((match, index) => <article className="sample-career-match" data-sample-career-match key={match.title}>
                <header><div><span>Match {index + 1}</span><h3>{match.title}</h3></div><strong>{match.score}<small>/100</small></strong></header>
                <ul className="sample-career-fit-tags" aria-label={`${match.title} fit signals`}>{match.fits.map((fit) => <li key={fit}>{fit}</li>)}</ul>
                <dl>
                  <div><dt>Why it fits</dt><dd>{match.evidence}</dd></div>
                  <div><dt>Trade-off</dt><dd>{match.tradeoff}</dd></div>
                  <div><dt>Validation experiment</dt><dd>{match.experiment}</dd></div>
                </dl>
              </article>)}
            </div>
            <Link className="text-link" href="/careers">Explore reviewed career profiles</Link>
          </ReportSection>

          <ReportSection index={7} {...sampleReportSections[6]}>
            <div className="sample-report-priority-list">
              <article><span>01</span><div><h3>Research synthesis</h3><p>Move from collecting observations to a concise evidence-backed recommendation.</p><strong>Proof: a research readout with themes, evidence, and one decision.</strong></div></article>
              <article><span>02</span><div><h3>Role-specific craft</h3><p>Choose one target path and practice its core artifact rather than learning several tools without context.</p><strong>Proof: a prototype, learning module, content model, or service map.</strong></div></article>
              <article><span>03</span><div><h3>Outcome measurement</h3><p>Define how the work changed understanding, behavior, efficiency, or task completion.</p><strong>Proof: before/after evidence and a truthful explanation of your contribution.</strong></div></article>
            </div>
          </ReportSection>

          <ReportSection index={8} {...sampleReportSections[7]}>
            <div className="sample-report-two-column sample-report-ai-grid">
              <div><span className="sample-report-mini-label">Risk to monitor</span><h3>Routine production can accelerate</h3><p>Drafting, summarizing, basic layouts, and initial analysis may require less manual time. Roles still need people who frame the question, verify evidence, and own consequences.</p></div>
              <div><span className="sample-report-mini-label">Leverage opportunity</span><h3>Use AI to widen exploration</h3><p>Use AI for alternatives and first drafts, then check claims against source material, user evidence, policy, and domain constraints before acting.</p></div>
            </div>
            <ul className="sample-report-checklist"><li>Do not upload confidential employer or participant data without authorization.</li><li>Keep a source trail for factual claims and research summaries.</li><li>Be ready to explain your own judgment, edits, and final decision.</li></ul>
          </ReportSection>

          <ReportSection index={9} {...sampleReportSections[8]}>
            <div className="sample-report-roadmap">
              {sampleRoadmap.map((phase) => <article key={phase.days}><span>{phase.days}</span><h3>{phase.title}</h3><ul>{phase.actions.map((action) => <li key={action}>{action}</li>)}</ul><strong>Outcome: {phase.outcome}</strong></article>)}
            </div>
          </ReportSection>

          <ReportSection index={10} {...sampleReportSections[9]}>
            <div className="sample-report-two-column">
              <div><h3>Resume themes</h3><ul><li>Frame ambiguous problems and identify the user or business need.</li><li>Show the research, analysis, or design action you personally took.</li><li>State a measured outcome or the evidence gained without exaggeration.</li></ul></div>
              <div><h3>Interview themes</h3><ul><li>A time feedback changed your original approach.</li><li>How you balanced user needs with delivery constraints.</li><li>How you verified an AI-assisted or evidence-based recommendation.</li></ul></div>
            </div>
            <div className="sample-report-worksheet-preview">
              <div><span className="eyebrow">Practical PDF worksheets</span><h3>Turn the report into evidence</h3><p>The complete PDF includes guided pages for comparing roles, planning skill experiments, tracking 30/60/90-day progress, and preparing truthful resume and interview evidence.</p></div>
              <ul>{sampleWorksheets.map((worksheet) => <li key={worksheet}>{worksheet}</li>)}</ul>
            </div>
          </ReportSection>
        </article>
      </div>
    </section>

    <section className="section sample-report-pdf-section">
      <div className="shell">
        <div className="sample-report-pdf-heading"><div><p className="eyebrow">Delivery preview</p><h2>Read the 10+ page sample PDF</h2><p>This public PDF uses the same section structure and practical worksheet format as the paid report, with a fictional profile and permanent sample watermark.</p></div><a className="btn btn-secondary" href="/sample-career-report.pdf" target="_blank" rel="noreferrer">View Sample PDF</a></div>
        <a className="sample-report-pdf-preview" href="/sample-career-report.pdf" target="_blank" rel="noreferrer" aria-label="Open the complete sample career report PDF">
          <Image src="/sample-career-report-preview.jpg" width={1020} height={1320} alt="Cover of the Sample Complete Career Report PDF" priority unoptimized />
          <span>Open all 11 sample pages</span>
        </a>
      </div>
    </section>

    <section className="section sample-report-final-cta">
      <div className="shell sample-report-final-panel">
        <div><p className="eyebrow">Your next step</p><h2>Start with the free result.</h2><p>Purchase only if you want the complete report, five evidence-linked career hypotheses, and practical worksheets.</p></div>
        <div className="sample-report-actions"><Link className="btn btn-primary" href="/test">Start Free Career Test</Link><Link className="btn btn-secondary" href="/pricing">Compare Report Options</Link></div>
      </div>
    </section>
  </main>;
}
