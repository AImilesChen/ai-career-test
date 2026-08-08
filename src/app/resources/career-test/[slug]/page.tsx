import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ContentAnalytics } from '@/components/ContentAnalytics';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { TrackedLink } from '@/components/TrackedLink';
import { careerTestGuides, getCareerTestGuide } from '@/lib/career-test-guides';
import { siteUrl } from '@/lib/content';

export function generateStaticParams() {
  return careerTestGuides.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const guide = getCareerTestGuide((await params).slug);
  if (!guide) return {};
  const canonical = `/resources/career-test/${guide.slug}`;
  return {
    title: { absolute: guide.title },
    description: guide.description,
    alternates: { canonical },
    openGraph: {
      title: guide.title,
      description: guide.description,
      url: `${siteUrl}${canonical}`,
      type: 'article',
    },
    twitter: { card: 'summary', title: guide.title, description: guide.description },
  };
}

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
    dateModified: '2026-08-08',
  };
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Free Career Test', item: siteUrl },
      { '@type': 'ListItem', position: 2, name: guide.h1, item: canonical },
    ],
  };

  return <main id="main">
    <ContentAnalytics contentType="career_test_guide" />
    <script type="application/ld+json">{JSON.stringify([articleSchema, breadcrumbSchema])}</script>
    <section className="section"><div className="shell prose">
      <nav aria-label="Breadcrumb"><Link href="/">Free Career Test</Link> <span aria-hidden="true">/</span> <span>{guide.h1}</span></nav>
      <p className="eyebrow">{guide.eyebrow}</p>
      <h1>{guide.h1}</h1>
      <p className="page-intro">{guide.intro}</p>
      <div className="panel result-card" aria-labelledby="short-answer-heading">
        <h2 id="short-answer-heading">Short answer</h2>
        <p>{guide.shortAnswer}</p>
      </div>
      <p><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_primary' }} className="btn btn-primary" href="/test">Start the free career test</TrackedLink></p>
    </div></section>

    {guide.sections.map((section, index) => <section className="section" key={section.heading}><div className="shell prose">
      <p className="eyebrow">{String(index + 1).padStart(2, '0')}</p>
      <h2>{section.heading}</h2>
      {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      {section.bullets ? <ul>{section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul> : null}
    </div></section>)}

    <section className="section" aria-labelledby="related-career-test-guides"><div className="shell">
      <p className="eyebrow">Continue exploring</p>
      <h2 id="related-career-test-guides">Related career test guides</h2>
      <div className="grid3">
        {related.map((item) => <article className="panel result-card" key={item.slug}>
          <h3><Link href={`/resources/career-test/${item.slug}`}>{item.h1}</Link></h3>
          <p className="muted">{item.description}</p>
        </article>)}
      </div>
      <p><TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/report/sample', placement: 'guide_related' }} href="/report/sample">See a sample career report</TrackedLink> or <TrackedLink analyticsEvent="content_cta_click" analyticsProperties={{ content_type: 'career_test_guide', destination: '/test', placement: 'guide_related' }} href="/test">take the free career test</TrackedLink>.</p>
    </div></section>

    <FAQ items={guide.faq} title={`Questions about ${guide.h1.toLowerCase()}`} />
    <FAQSchema items={guide.faq} />
  </main>;
}
