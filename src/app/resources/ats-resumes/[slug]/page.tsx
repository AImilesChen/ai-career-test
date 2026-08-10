import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { TrackedLink } from '@/components/TrackedLink';
import { atsResources, getAtsResource } from '@/lib/ats-resources';
import { siteUrl } from '@/lib/content';

const formatGuideSections = [
  { id: 'reading-order', label: 'Reading order' },
  { id: 'familiar-sections', label: 'Familiar sections' },
  { id: 'format-comparison', label: 'Format comparison' },
  { id: 'export-checklist', label: 'Export checklist' },
] as const;

const formatGuideShortAnswer = [
  'Use a clear one-column layout.',
  'Keep essential information in selectable text.',
  'Use familiar section headings.',
  'Test the final PDF or DOCX before applying.',
] as const;

const readingOrder = ['Contact', 'Summary', 'Experience', 'Education', 'Skills'] as const;

const resumeFormats = [
  {
    name: 'Reverse chronological',
    fit: 'Best when recent experience supports the target role.',
    caution: 'Keep titles, employers, and dates together.',
  },
  {
    name: 'Hybrid',
    fit: 'Useful for career changers or mixed experience.',
    caution: 'Lead with relevant skills, but preserve the full timeline.',
  },
  {
    name: 'Functional',
    fit: 'Places skills before work history.',
    caution: 'May make it harder to connect evidence to employers and dates.',
  },
] as const;

const exportChecklist = [
  'Reopen the exported file.',
  'Select and copy the text.',
  'Test every link.',
  'Inspect page breaks.',
  'Confirm bullets, dates, and headings stay with the right content.',
] as const;

export function generateStaticParams() {
  return atsResources.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const resource = getAtsResource((await params).slug);
  if (!resource) return {};
  const canonical = `/resources/ats-resumes/${resource.slug}`;
  return {
    title: { absolute: resource.title },
    description: resource.description,
    alternates: { canonical },
    openGraph: {
      title: resource.title,
      description: resource.description,
      url: `${siteUrl}${canonical}`,
      type: 'article',
    },
    twitter: { card: 'summary', title: resource.title, description: resource.description },
  };
}

export default async function AtsResourcePage({ params }: { params: Promise<{ slug: string }> }) {
  const resource = getAtsResource((await params).slug);
  if (!resource) notFound();
  const canonical = `${siteUrl}/resources/ats-resumes/${resource.slug}`;
  const related = resource.relatedSlugs.map((slug) => getAtsResource(slug)).filter((item) => item !== undefined);
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: resource.h1,
    description: resource.description,
    mainEntityOfPage: canonical,
    author: { '@type': 'Organization', name: 'AI Career Test', url: siteUrl },
    publisher: { '@type': 'Organization', name: 'AI Career Test', url: siteUrl },
    datePublished: '2026-08-08',
    dateModified: '2026-08-08',
  };
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ATS Resume Checker', item: `${siteUrl}/ats-resume-checker` },
      { '@type': 'ListItem', position: 2, name: resource.h1, item: canonical },
    ],
  };

  const isFormatGuide = resource.slug === 'best-resume-format-for-ats';

  return <main id="main" className={isFormatGuide ? 'ats-format-guide' : undefined}>
    <ContentAnalytics contentType="ats_guide" />
    <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>

    {isFormatGuide ? <>
      <section className="ats-format-hero" aria-labelledby="ats-format-title"><div className="shell">
        <nav className="ats-format-breadcrumb" aria-label="Breadcrumb">
          <Link href="/ats-resume-checker">ATS Resume Checker</Link>
          <span aria-hidden="true">/</span>
          <span>{resource.h1}</span>
        </nav>
        <div className="ats-format-hero-grid">
          <div className="ats-format-hero-copy">
            <p className="eyebrow">{resource.eyebrow}</p>
            <h1 id="ats-format-title">{resource.h1}</h1>
            <p className="ats-format-intro">{resource.intro}</p>
            <section className="ats-format-short-answer" aria-labelledby="short-answer-heading">
              <p className="eyebrow">Quick guidance</p>
              <h2 id="short-answer-heading">Short answer</h2>
              <ul>{formatGuideShortAnswer.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
            <div className="ats-format-primary-action">
              <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/ats-resume-checker', placement: 'guide_primary' }} className="btn btn-primary" href="/ats-resume-checker">Check your resume privately</TrackedLink>
              <p>PDF or DOCX · Private scan · No hiring guarantee</p>
            </div>
          </div>
          <aside className="ats-format-resume-preview" role="region" aria-label="ATS-friendly resume layout">
            <div className="ats-format-preview-heading">
              <span>ATS-safe anatomy</span>
              <strong>One clear column</strong>
            </div>
            <div className="ats-format-document" aria-hidden="true">
              <header><span>Contact details</span><i /></header>
              <section><strong>Professional summary</strong><i /><i /></section>
              <section><strong>Experience</strong><i /><i /><i /></section>
              <section><strong>Education</strong><i /></section>
              <section><strong>Skills</strong><i /><i /></section>
            </div>
            <p>Essential information stays in selectable text and follows a predictable top-to-bottom order.</p>
          </aside>
        </div>
      </div></section>

      <section className="ats-format-article"><div className="shell ats-format-article-grid">
        <nav className="ats-format-toc" aria-label="On this page">
          <p className="eyebrow">On this page</p>
          <ol>{formatGuideSections.map((item, index) => <li key={item.id}><a href={`#${item.id}`}><span>{String(index + 1).padStart(2, '0')}</span>{item.label}</a></li>)}</ol>
        </nav>
        <details className="ats-format-mobile-toc">
          <summary>In this guide</summary>
          <nav aria-label="Mobile guide sections"><ol>{formatGuideSections.map((item, index) => <li key={item.id}><a href={`#${item.id}`}>{String(index + 1).padStart(2, '0')} · {item.label}</a></li>)}</ol></nav>
        </details>
        <article className="ats-format-prose">
          <section id="reading-order" className="ats-format-section" aria-labelledby="reading-order-title">
            <p className="eyebrow">01</p>
            <h2 id="reading-order-title">{resource.sections[0].heading}</h2>
            <p>{resource.sections[0].paragraphs[0]}</p>
            <ol className="ats-format-reading-order" aria-label="Recommended resume reading order">
              {readingOrder.map((item, index) => <li key={item}><span>{String(index + 1).padStart(2, '0')}</span><strong>{item}</strong></li>)}
            </ol>
            <p className="ats-format-note">{resource.sections[0].paragraphs[1]}</p>
          </section>

          <section id="familiar-sections" className="ats-format-section" aria-labelledby="familiar-sections-title">
            <p className="eyebrow">02</p>
            <h2 id="familiar-sections-title">{resource.sections[1].heading}</h2>
            <p>{resource.sections[1].paragraphs[0]}</p>
            <ul className="ats-format-checklist">
              {resource.sections[1].bullets?.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>

          <section id="format-comparison" className="ats-format-section" aria-labelledby="format-comparison-title">
            <p className="eyebrow">03</p>
            <h2 id="format-comparison-title">{resource.sections[2].heading}</h2>
            <p>Choose the format that keeps both relevance and chronology clear.</p>
            <div className="ats-format-comparison" role="region" aria-label="Resume format comparison">
              {resumeFormats.map((format) => <article key={format.name}>
                <h3>{format.name}</h3>
                <p>{format.fit}</p>
                <p><strong>Watch for:</strong> {format.caution}</p>
              </article>)}
            </div>
            <p className="ats-format-note">{resource.sections[2].paragraphs[1]}</p>
          </section>

          <section id="export-checklist" className="ats-format-section" aria-labelledby="export-checklist-title">
            <p className="eyebrow">04</p>
            <h2 id="export-checklist-title">{resource.sections[3].heading}</h2>
            <p>The file that looks correct in an editor may change during export. Check the exact PDF or DOCX you plan to submit.</p>
            <ul className="ats-format-export-checklist" aria-label="Final file export checklist">
              {exportChecklist.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
        </article>
      </div></section>
    </> : <>
      <section className="section"><div className="shell prose">
        <nav aria-label="Breadcrumb"><Link href="/ats-resume-checker">ATS Resume Checker</Link> <span aria-hidden="true">/</span> <span>{resource.h1}</span></nav>
        <p className="eyebrow">{resource.eyebrow}</p>
        <h1>{resource.h1}</h1>
        <p className="page-intro">{resource.intro}</p>
        <div className="panel result-card" aria-labelledby="short-answer-heading">
          <h2 id="short-answer-heading">Short answer</h2>
          <p>{resource.shortAnswer}</p>
        </div>
        <p><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/ats-resume-checker', placement: 'guide_primary' }} className="btn btn-primary" href="/ats-resume-checker">Check your resume privately</TrackedLink></p>
      </div></section>

      {resource.sections.map((section, index) => <section className="section" key={section.heading}><div className="shell prose">
        <p className="eyebrow">{String(index + 1).padStart(2, '0')}</p>
        <h2>{section.heading}</h2>
        {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        {section.bullets ? <ul>{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul> : null}
      </div></section>)}
    </>}

    <section className={isFormatGuide ? 'ats-format-related' : 'section'} aria-labelledby="related-ats-guides"><div className="shell">
      <p className="eyebrow">Continue the task</p>
      <h2 id="related-ats-guides">Related ATS resume guides</h2>
      <div className={isFormatGuide ? 'ats-format-related-grid' : 'grid3'}>
        {related.map((item) => <article className={isFormatGuide ? 'ats-format-related-card' : 'panel result-card'} key={item.slug}>
          {isFormatGuide && item.slug === 'how-to-check-if-resume-is-ats-friendly' ? <span>Recommended next step</span> : null}
          {isFormatGuide ? <>
            <h3>{item.h1}</h3>
            <p>{item.description}</p>
            <Link href={`/resources/ats-resumes/${item.slug}`} aria-label={`Read guide: ${item.h1}`}>Read guide →</Link>
          </> : <>
            <h3><Link href={`/resources/ats-resumes/${item.slug}`}>{item.h1}</Link></h3>
            <p className="muted">{item.description}</p>
          </>}
        </article>)}
      </div>
      <p className={isFormatGuide ? 'ats-format-related-footer' : undefined}><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/resume-templates', placement: 'guide_related' }} href="/resume-templates">Compare ATS-friendly resume templates</TrackedLink>{!isFormatGuide ? <> or <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/ats-resume-checker', placement: 'guide_related' }} href="/ats-resume-checker">run a private ATS resume scan</TrackedLink>.</> : null}</p>
    </div></section>

    <FAQ items={resource.faq} title={isFormatGuide ? 'ATS resume format FAQ' : `Questions about ${resource.h1.toLowerCase()}`} />
    <FAQSchema items={resource.faq} />

    {isFormatGuide ? <section className="ats-format-final-cta" aria-label="Check your final resume file"><div className="shell"><div>
      <p className="eyebrow">Before you apply</p>
      <h2>Test the final file, not only the editor.</h2>
      <p>Upload your PDF or DOCX to review reading order, headings, dates, links, and role evidence. No checker can guarantee an employer outcome.</p>
    </div><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/ats-resume-checker', placement: 'guide_final' }} className="btn btn-primary" href="/ats-resume-checker">Check your resume privately</TrackedLink></div></section> : null}
  </main>;
}
