import type { Metadata } from 'next';
import Link from 'next/link';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { ResumeUpload } from '@/components/resume/ResumeUpload';
import { atsResources } from '@/lib/ats-resources';
import { siteUrl } from '@/lib/content';

export const metadata: Metadata = {
  title: { absolute: 'Free ATS Resume Checker — Private Resume Review' },
  description: 'Use a free ATS resume checker to review PDF or DOCX readability, structure, job-description evidence, and traceable resume improvements privately.',
  alternates: { canonical: '/ats-resume-checker' },
  openGraph: { title: 'Free ATS Resume Checker — Private Resume Review', description: 'Review resume readability, structure, and job-description evidence without an official ATS score or outcome promise.', url: `${siteUrl}/ats-resume-checker`, type: 'website' },
};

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
        <section className="resume-v5-panel resume-v5-ledger"><div className="resume-v5-panel-title"><h2>Usage Ledger</h2><span aria-hidden="true">▤</span></div><div className="resume-v5-ledger-row"><span>Anonymous scan</span><strong>1 total</strong></div><p className="resume-v5-overline">Resume Direction Pack</p><div className="resume-v5-ledger-row"><span>Target role / JD</span><strong>1 mapped</strong></div><div className="resume-v5-ledger-row"><span>Tailor iterations</span><strong>3 total</strong></div><div className="resume-v5-ledger-row"><span>Re-scans</span><strong>3 total</strong></div><div className="resume-v5-ledger-row"><span>Export packages</span><strong>5 total</strong></div><small>Usage totals do not automatically reset. One-time purchase limits apply.</small></section>
        <section className="resume-v5-panel"><div className="resume-v5-panel-title"><h2>Evidence Map</h2><span className="resume-v5-gold" aria-hidden="true">✦</span></div><p>How source text is categorized against requirements:</p><div className="resume-v5-evidence-preview">{evidence.map(([tone,label,detail]) => <div key={tone}><span className={`resume-v5-dot ${tone}`} /><strong>{label}</strong><small>{detail}</small></div>)}</div></section>
        <section className="resume-v5-panel resume-v5-transparency"><h2>Transparency: what this tool does not do</h2><ul><li>Provide a definitive employer or vendor “ATS score.”</li><li>Guarantee interviews or application success.</li><li>Invent skills, metrics, credentials, or experience.</li><li>Automatically apply to jobs on your behalf.</li></ul></section>
      </aside>
    </div></section>
    <section className="resume-v5-after"><div className="shell"><div><p className="resume-v5-kicker">How it works</p><h2>Evidence before rewriting.</h2></div><ol><li><span>01</span><strong>Upload privately</strong><p>PDF or DOCX files are validated by the secure service.</p></li><li><span>02</span><strong>Review diagnostics</strong><p>Inspect four evidence states, priorities, and limitations.</p></li><li><span>03</span><strong>Choose traceable edits</strong><p>Pack actions require verified access and source provenance.</p></li></ol><Link className="btn btn-secondary" href="/pricing">View Resume Direction Pack · $19.99</Link></div></section>
    <section className="section" aria-labelledby="ats-review-checks"><div className="shell prose"><p className="eyebrow">Traceable diagnostics</p><h2 id="ats-review-checks">What this resume review checks</h2><p>An ATS resume checker should help you identify practical risks without pretending to reproduce every employer system. This review looks for readable structure, recognizable section content, role-relevant terminology, and evidence that supports the requirements in a job description.</p><p>The findings separate supported evidence from missing wording, missing evidence, and ambiguous claims. That distinction matters: a wording gap may be clarified from facts already in your resume, while a true evidence gap should never be filled with an invented skill, metric, credential, or experience.</p></div></section>
    <section className="section"><div className="shell grid3">
      <article className="panel result-card"><h2>Readable structure</h2><p className="muted">Review whether headings, sections, and text are clear enough to inspect. Decorative layouts, image-only text, and unusual structures can make both automated and human review harder.</p></article>
      <article className="panel result-card"><h2>Job-description alignment</h2><p className="muted">Compare the language of a target role with evidence already present in your resume. Similar concepts may use different terminology, but keywords should remain truthful and relevant.</p></article>
      <article className="panel result-card"><h2>Evidence quality</h2><p className="muted">Distinguish a supported accomplishment from a vague claim. Strong evidence explains what you did, the context, and a result you can defend in an interview.</p></article>
    </div></section>
    <section className="section"><div className="shell prose"><p className="eyebrow">Practical preparation</p><h2>How to make your resume easier for an ATS to read</h2><p>Use familiar section headings such as Experience, Education, and Skills. Keep the main content as selectable text, choose a simple reading order, and avoid relying on icons, graphics, or text embedded only in images to communicate essential qualifications.</p><p>When a posting uses specific terminology, include that language only where it accurately describes your background. A useful resume does more than repeat keywords: it connects role-relevant skills to truthful examples, responsibilities, and outcomes. Review every suggested change before using it.</p><p>If you need a clearer layout, compare the <Link href="/resume-templates">ATS-friendly resume templates</Link>. If you are still deciding what roles to pursue, use the <Link href="/career-test">career direction assessment</Link> or <Link href="/careers">explore reviewed career paths</Link> before tailoring an application.</p></div></section>
    <section className="section"><div className="shell prose"><p className="eyebrow">Two review modes</p><h2>Scan with or without a job description</h2><p>Without a target description, the basic scan focuses on general document readability, structure, and evidence quality. This is useful when you want to identify broad issues before choosing a specific opening.</p><p>Adding a job description makes the comparison more focused. The review can identify requirements that your source text supports, concepts that may need clearer wording, and requirements for which the resume provides no evidence. It still cannot know an employer’s private configuration or hiring decision.</p></div></section>
    <section className="section"><div className="shell prose"><p className="eyebrow">Privacy and limits</p><h2>Review the evidence, not a made-up pass score</h2><p>There is no universal ATS score shared by every employer. Vendors parse documents differently, recruiters configure workflows differently, and final decisions involve more than software. The tool therefore presents bounded findings rather than claiming that a resume will pass.</p><p>Your uploaded materials remain part of a private workflow and must be information you are authorized to use. Read the <Link href="/privacy">Privacy Policy</Link> for current retention details and the <Link href="/ai-policy">AI Policy</Link> for model-processing boundaries.</p></div></section>
    <section className="section" aria-labelledby="ats-resume-resources"><div className="shell"><p className="eyebrow">ATS resume resources</p><h2 id="ats-resume-resources">Solve the next resume question</h2><p className="muted page-intro">Use these focused guides to understand ATS checks, compare your resume with a job description, choose a readable format, and keep every change supported by real evidence.</p><div className="grid3">{atsResources.map((resource) => <article className="panel result-card" key={resource.slug}><h3><Link href={`/resources/ats-resumes/${resource.slug}`}>{resource.h1}</Link></h3><p className="muted">{resource.description}</p></article>)}</div></div></section>
    <FAQ items={atsFaq} title="ATS resume checker questions" />
    <FAQSchema items={atsFaq} />
  </main>;
}
