import type { Metadata } from 'next';
import Link from 'next/link';
import { ResumeUpload } from '@/components/resume/ResumeUpload';
import { siteUrl } from '@/lib/content';

export const metadata: Metadata = {
  title: 'ATS Resume Checker — Evidence-Based Resume Review',
  description: 'Privately review a PDF or DOCX for readability, job-description evidence, and traceable resume improvements. One anonymous basic scan.',
  alternates: { canonical: '/ats-resume-checker' },
  openGraph: { title: 'ATS Resume Checker — Evidence-Based Resume Review', description: 'Private, evidence-led resume diagnostics without an official ATS score or outcome promise.', url: `${siteUrl}/ats-resume-checker`, type: 'website' },
};

const schema = { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'ATS Resume Checker', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: `${siteUrl}/ats-resume-checker`, offers: { '@type': 'Offer', price: '0.00', priceCurrency: 'USD', description: 'One anonymous basic resume scan' } };
const evidence = [
  ['supported', 'Supported', 'Clear source evidence found.'],
  ['wording', 'Missing wording', 'Existing evidence may need closer terminology.'],
  ['missing', 'Missing evidence', 'A requirement is not supported by source facts.'],
  ['ambiguous', 'Ambiguous', 'The wording needs human review.'],
] as const;

export default async function AtsResumeCheckerPage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const targetId = String((await searchParams).target || '').slice(0, 180);
  return <main id="main" className="resume-v5-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
    <section className="resume-v5-checker"><div className="shell resume-v5-checker-grid">
      <div className="resume-v5-checker-primary">
        <header className="resume-v5-checker-hero"><p className="resume-v5-kicker"><span aria-hidden="true">◎</span> ATS Resume Checker</p><h1>Review your resume with clear evidence</h1><p>Analyze wording and structure against a specific job description. See evidence gaps and semantic mismatches without an invented employer score or a promise of application success.</p></header>
        <ResumeUpload targetId={targetId} />
      </div>
      <aside className="resume-v5-checker-rail" aria-label="Resume checker details">
        <section className="resume-v5-panel resume-v5-ledger"><div className="resume-v5-panel-title"><h2>Usage Ledger</h2><span aria-hidden="true">▤</span></div><div className="resume-v5-ledger-row"><span>Anonymous scan</span><strong>1 total</strong></div><p className="resume-v5-overline">Resume Direction Pack</p><div className="resume-v5-ledger-row"><span>Target role / JD</span><strong>1 mapped</strong></div><div className="resume-v5-ledger-row"><span>Tailor iterations</span><strong>3 total</strong></div><div className="resume-v5-ledger-row"><span>Re-scans</span><strong>3 total</strong></div><div className="resume-v5-ledger-row"><span>Export packages</span><strong>5 total</strong></div><small>Usage totals do not automatically reset. One-time purchase limits apply.</small></section>
        <section className="resume-v5-panel"><div className="resume-v5-panel-title"><h2>Evidence Map</h2><span className="resume-v5-gold" aria-hidden="true">✦</span></div><p>How source text is categorized against requirements:</p><div className="resume-v5-evidence-preview">{evidence.map(([tone,label,detail]) => <div key={tone}><span className={`resume-v5-dot ${tone}`} /><strong>{label}</strong><small>{detail}</small></div>)}</div></section>
        <section className="resume-v5-panel resume-v5-transparency"><h2>Transparency: what this tool does not do</h2><ul><li>Provide a definitive employer or vendor “ATS score.”</li><li>Guarantee interviews or application success.</li><li>Invent skills, metrics, credentials, or experience.</li><li>Automatically apply to jobs on your behalf.</li></ul></section>
      </aside>
    </div></section>
    <section className="resume-v5-after"><div className="shell"><div><p className="resume-v5-kicker">How it works</p><h2>Evidence before rewriting.</h2></div><ol><li><span>01</span><strong>Upload privately</strong><p>PDF or DOCX files are validated by the secure service.</p></li><li><span>02</span><strong>Review diagnostics</strong><p>Inspect four evidence states, priorities, and limitations.</p></li><li><span>03</span><strong>Choose traceable edits</strong><p>Pack actions require verified access and source provenance.</p></li></ol><Link className="btn btn-secondary" href="/pricing">View Resume Direction Pack · $19.99</Link></div></section>
  </main>;
}
