import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { TrackedLink } from '@/components/TrackedLink';
import { atsResources, getAtsResource } from '@/lib/ats-resources';
import { siteUrl } from '@/lib/content';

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

  const isFeaturedExplainer = resource.slug === 'what-is-an-ats-resume-checker';
  const chapterKinds = ['editorial', 'checklist', 'boundary', 'steps'] as const;

  return <main id="main" className={isFeaturedExplainer ? 'ats-guide-page-featured' : undefined}>
    <ContentAnalytics contentType="ats_guide" />
    <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>
    {isFeaturedExplainer ? <section className="ats-guide-hero"><div className="shell ats-guide-hero-grid">
      <div className="ats-guide-hero-copy">
        <nav className="ats-guide-breadcrumb" aria-label="Breadcrumb"><Link href="/ats-resume-checker">ATS Resume Checker</Link> <span aria-hidden="true">/</span> <span>{resource.h1}</span></nav>
        <p className="eyebrow">{resource.eyebrow}</p>
        <h1>{resource.h1}</h1>
        <p className="page-intro">{resource.intro}</p>
      </div>
      <aside className="ats-guide-answer-card" aria-labelledby="short-answer-heading">
        <h2 id="short-answer-heading">Short answer</h2>
        <p>{resource.shortAnswer}</p>
        <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/ats-resume-checker', placement: 'guide_primary' }} className="btn btn-primary" href="/ats-resume-checker">Check your resume privately</TrackedLink>
      </aside>
    </div></section> : <section className="section"><div className="shell prose">
      <nav aria-label="Breadcrumb"><Link href="/ats-resume-checker">ATS Resume Checker</Link> <span aria-hidden="true">/</span> <span>{resource.h1}</span></nav>
      <p className="eyebrow">{resource.eyebrow}</p>
      <h1>{resource.h1}</h1>
      <p className="page-intro">{resource.intro}</p>
      <div className="panel result-card" aria-labelledby="short-answer-heading">
        <h2 id="short-answer-heading">Short answer</h2>
        <p>{resource.shortAnswer}</p>
      </div>
      <p><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/ats-resume-checker', placement: 'guide_primary' }} className="btn btn-primary" href="/ats-resume-checker">Check your resume privately</TrackedLink></p>
    </div></section>}

    {resource.sections.map((section, index) => isFeaturedExplainer ? <section className="ats-guide-chapter" data-chapter-kind={chapterKinds[index]} key={section.heading}><div className="shell ats-guide-chapter-inner">
      <header className="ats-guide-chapter-heading">
        <p className="eyebrow">{String(index + 1).padStart(2, '0')}</p>
        <h2>{section.heading}</h2>
      </header>
      <div className="ats-guide-chapter-body">
        {index === 2 ? <div className="ats-guide-boundary-panel">{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div> : index === 3 ? <div className="ats-guide-steps">{section.paragraphs.map((paragraph, stepIndex) => <article key={paragraph}><span>Step {stepIndex + 1}</span><p>{paragraph}</p></article>)}</div> : <>{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}{section.bullets ? <ul className="ats-guide-checklist">{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul> : null}</>}
      </div>
    </div></section> : <section className="section" key={section.heading}><div className="shell prose">
      <p className="eyebrow">{String(index + 1).padStart(2, '0')}</p>
      <h2>{section.heading}</h2>
      {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      {section.bullets ? <ul>{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul> : null}
    </div></section>)}

    <section className="section" aria-labelledby="related-ats-guides"><div className="shell">
      <p className="eyebrow">Continue the task</p>
      <h2 id="related-ats-guides">Related ATS resume guides</h2>
      <div className="grid3">
        {related.map((item) => <article className="panel result-card" key={item.slug}>
          <h3><Link href={`/resources/ats-resumes/${item.slug}`}>{item.h1}</Link></h3>
          <p className="muted">{item.description}</p>
        </article>)}
      </div>
      <p><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/resume-templates', placement: 'guide_related' }} href="/resume-templates">Compare ATS-friendly resume templates</TrackedLink> or <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'ats_guide', destination: '/ats-resume-checker', placement: 'guide_related' }} href="/ats-resume-checker">run a private ATS resume scan</TrackedLink>.</p>
    </div></section>

    <FAQ items={resource.faq} title={`Questions about ${resource.h1.toLowerCase()}`} />
    <FAQSchema items={resource.faq} />
  </main>;
}
