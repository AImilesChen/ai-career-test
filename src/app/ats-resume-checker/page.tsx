import type { Metadata } from 'next';
import Link from 'next/link';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { ResumeUpload } from '@/components/resume/ResumeUpload';
import { atsResources } from '@/lib/ats-resources';
import { siteUrl } from '@/lib/content';
import { publicPageMetadata } from '@/lib/seo-metadata';

export const metadata: Metadata = publicPageMetadata({
  title: 'Free ATS Resume Checker — Private Resume Review',
  description: 'Use a free ATS resume checker to review PDF or DOCX readability, structure, job-description evidence, and traceable resume improvements privately.',
  path: '/ats-resume-checker',
  image: 'ats',
});

const schema = { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'ATS Resume Checker', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: `${siteUrl}/ats-resume-checker`, offers: { '@type': 'Offer', price: '0.00', priceCurrency: 'USD', description: 'One anonymous basic resume scan' } };
const evidence = [
  ['supported', 'Supported', 'Clear source evidence found.'],
  ['wording', 'Missing wording', 'Existing evidence may need closer terminology.'],
  ['missing', 'Missing evidence', 'A requirement is not supported by source facts.'],
  ['ambiguous', 'Ambiguous', 'The wording needs human review.'],
] as const;
const atsFaq = [
  { q: 'Is this ATS resume checker free?', a: 'One anonymous basic scan is available for free. It reviews the supported file and presents bounded diagnostics. Additional Resume Direction Pack actions have separate one-time access and finite usage limits.' },
  { q: 'Can I upload a PDF or DOCX resume?', a: 'Yes. The upload accepts PDF or DOCX files up to 10 MB. Use a file with selectable, readable text; image-only or unusually formatted documents may provide less useful evidence.' },
  { q: 'Should I include a job description?', a: 'A job description is optional. Without one, the review can inspect general readability and structure. With one, it can compare source evidence and wording against the specific role requirements.' },
  { q: 'Does an ATS review guarantee that my resume will pass?', a: 'No. Employers use different systems, settings, and hiring processes. This tool does not provide an official vendor score or guarantee an interview, application success, or a particular screening outcome.' },
  { q: 'What should I do after the scan?', a: 'Review each finding against your source facts. Keep supported wording, clarify ambiguous language, add missing evidence only when it is true, and choose a readable template before exporting an application copy.' },
  { q: 'Is my resume private?', a: 'The scan is designed as a private workflow. Do not upload information you are not authorized to share. Current retention and processing boundaries are described in the Privacy Policy and AI Policy.' },
] as const;

export default async function AtsResumeCheckerPage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const targetId = String((await searchParams).target || '').slice(0, 180);
  return <main id="main" className="resume-v5-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
    <section className="resume-v5-checker"><div className="shell resume-v5-checker-grid">
      <div className="resume-v5-checker-primary">
        <header className="resume-v5-checker-hero"><p className="resume-v5-kicker"><span aria-hidden="true">◎</span> Private resume review</p><h1>Free ATS Resume Checker with Clear Evidence</h1><p>Review a PDF or DOCX for readable structure, role-relevant wording, and source evidence. Add a target job description when you want a more specific comparison—without an invented employer score or a promise of application success.</p></header>
        <ResumeUpload targetId={targetId} />
      </div>
      <aside className="resume-v5-checker-rail" aria-label="Resume checker details">
        <section className="resume-v5-panel resume-v5-evidence-panel"><div className="resume-v5-panel-title"><h2>Evidence Map</h2><span className="resume-v5-gold" aria-hidden="true">✦</span></div><p>How source text is categorized against requirements:</p><div className="resume-v5-evidence-preview">{evidence.map(([tone,label,detail]) => <div key={tone}><span className={`resume-v5-dot ${tone}`} /><strong>{label}</strong><small>{detail}</small></div>)}</div></section>
        <section className="resume-v5-panel resume-v5-ledger"><div className="resume-v5-panel-title"><h2>Usage Ledger</h2><span aria-hidden="true">▤</span></div><div className="resume-v5-ledger-row"><span>Anonymous scan</span><strong>1 total</strong></div><p className="resume-v5-overline">Resume Direction Pack</p><div className="resume-v5-ledger-row"><span>Target role / JD</span><strong>1 mapped</strong></div><div className="resume-v5-ledger-row"><span>Tailor iterations</span><strong>3 total</strong></div><div className="resume-v5-ledger-row"><span>Re-scans</span><strong>3 total</strong></div><div className="resume-v5-ledger-row"><span>Export packages</span><strong>5 total</strong></div><small>Usage totals do not automatically reset. One-time purchase limits apply.</small></section>
        <section className="resume-v5-panel resume-v5-transparency"><h2>Transparency: what this tool does not do</h2><ul><li>Provide a definitive employer or vendor “ATS score.”</li><li>Guarantee interviews or application success.</li><li>Invent skills, metrics, credentials, or experience.</li><li>Automatically apply to jobs on your behalf.</li></ul></section>
      </aside>
    </div></section>
    <section className="resume-v5-after"><div className="shell"><div><p className="resume-v5-kicker">How it works</p><h2>Evidence before rewriting.</h2></div><ol><li><span>01</span><strong>Upload privately</strong><p>PDF or DOCX files are validated by the secure service.</p></li><li><span>02</span><strong>Review diagnostics</strong><p>Inspect four evidence states, priorities, and limitations.</p></li><li><span>03</span><strong>Choose traceable edits</strong><p>Pack actions require verified access and source provenance.</p></li></ol><Link className="btn btn-secondary" href="/pricing">View Resume Direction Pack · $19.99</Link></div></section>
    <section className="section ats-review-story" aria-labelledby="ats-review-checks"><div className="shell ats-review-layout">
      <div className="ats-review-copy"><p className="eyebrow">Traceable diagnostics</p><h2 id="ats-review-checks">What this resume review checks</h2><p>An ATS resume checker should surface practical risks without pretending to reproduce every employer system. This review looks at readable structure, role-relevant terminology, and evidence that supports a job requirement.</p><p>Each finding separates supported evidence from missing wording, missing evidence, and ambiguous claims—so a wording gap is never confused with permission to invent experience.</p></div>
      <article className="ats-result-preview" aria-labelledby="ats-result-preview-title"><header><div><p className="resume-v5-overline">Result preview</p><h3 id="ats-result-preview-title">Illustrative scan result</h3></div><span>De-identified example · no employer score</span></header><div className="ats-result-summary"><strong>Requirement</strong><span>Project delivery</span></div><div className="ats-result-row supported"><span className="resume-v5-dot supported" /><div><strong>Supported</strong><p>Source evidence describes leading a six-week launch with a measurable delivery outcome.</p></div></div><div className="ats-result-row wording"><span className="resume-v5-dot wording" /><div><strong>Missing wording</strong><p>The source shows stakeholder coordination but does not use the role’s “cross-functional” terminology.</p></div></div><div className="ats-result-row ambiguous"><span className="resume-v5-dot ambiguous" /><div><strong>Human review</strong><p>Confirm the scope and result before adopting a stronger claim.</p></div></div></article>
    </div></section>
    <section className="section ats-diagnostics"><div className="shell grid3">
      <article className="ats-diagnostic-card"><span aria-hidden="true">01</span><h2>Readable structure</h2><p>Check whether headings, sections, and selectable text follow a clear reading order for automated and human review.</p></article>
      <article className="ats-diagnostic-card"><span aria-hidden="true">02</span><h2>Job-description alignment</h2><p>Compare target-role language with evidence already present in the resume, without stuffing or inventing keywords.</p></article>
      <article className="ats-diagnostic-card"><span aria-hidden="true">03</span><h2>Evidence quality</h2><p>Separate defensible accomplishments from vague claims by looking for action, context, and a truthful outcome.</p></article>
    </div></section>
    <section className="section ats-preparation"><div className="shell"><div className="ats-section-heading"><div><p className="eyebrow">Practical preparation</p><h2>How to make your resume easier for an ATS to read</h2></div><p>Four checks make the document easier to inspect before you tailor it to a specific opening.</p></div><ul className="ats-checklist" aria-label="ATS readability checklist"><li><span>01</span><div><strong>Use familiar headings</strong><p>Label core sections Experience, Education, and Skills.</p></div></li><li><span>02</span><div><strong>Keep text selectable</strong><p>Do not rely on icons, graphics, or image-only text for essential qualifications.</p></div></li><li><span>03</span><div><strong>Follow a simple reading order</strong><p>Make responsibilities and outcomes easy to follow from top to bottom.</p></div></li><li><span>04</span><div><strong>Match language truthfully</strong><p>Use role terminology only where it accurately describes your background.</p></div></li></ul><p className="ats-related-links">Need a clearer layout? Compare the <Link href="/resume-templates">ATS-friendly resume templates</Link>. Still choosing a direction? Use the <Link href="/career-test">career direction assessment</Link> or <Link href="/careers">explore reviewed career paths</Link>.</p></div></section>
    <section className="section ats-modes" aria-label="Compare review modes"><div className="shell"><div className="ats-section-heading"><div><p className="eyebrow">Two review modes</p><h2>Scan with or without a job description</h2></div><p>Choose the level of comparison that matches where you are in the application process.</p></div><div className="ats-mode-grid"><article><span>General review</span><h3>Without a job description</h3><p>Focus on document readability, structure, and evidence quality before choosing a specific opening.</p><ul><li>Readable section structure</li><li>Evidence clarity</li><li>Broad document risks</li></ul></article><article className="is-focused"><span>Focused comparison</span><h3>With a job description</h3><p>Compare supported evidence and wording against a particular role without claiming knowledge of an employer’s private configuration.</p><ul><li>Requirement mapping</li><li>Terminology gaps</li><li>Unsupported requirements</li></ul></article></div></div></section>
    <section className="section ats-trust" aria-label="Privacy and limits"><div className="shell ats-trust-grid"><div><p className="eyebrow">Privacy and limits</p><h2>No made-up pass score</h2></div><div><p>There is no universal ATS score shared by every employer. Vendors parse documents differently, recruiters configure workflows differently, and final decisions involve more than software.</p><p>Your uploaded materials remain part of a private workflow and must be information you are authorized to use. Read the <Link href="/privacy">Privacy Policy</Link> for retention details and the <Link href="/ai-policy">AI Policy</Link> for model-processing boundaries.</p></div></div></section>
    <section className="section" aria-labelledby="ats-resume-resources"><div className="shell"><p className="eyebrow">ATS resume resources</p><h2 id="ats-resume-resources">Solve the next resume question</h2><p className="muted page-intro">Use these focused guides to understand ATS checks, compare your resume with a job description, choose a readable format, and keep every change supported by real evidence.</p><div className="grid3">{atsResources.map((resource) => <article className="panel result-card" key={resource.slug}><h3><Link href={`/resources/ats-resumes/${resource.slug}`}>{resource.h1}</Link></h3><p className="muted">{resource.description}</p></article>)}</div></div></section>
    <FAQ items={atsFaq} title="ATS resume checker questions" />
    <FAQSchema items={atsFaq} />
  </main>;
}
