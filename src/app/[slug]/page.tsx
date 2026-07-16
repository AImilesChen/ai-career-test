import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { seoPages } from '@/lib/content';
import { legalPages } from '@/lib/legal-content';
import { FAQ, FAQSchema } from '@/components/FAQ';

const socialImage = {
  url: '/og-career-test.png',
  width: 1200,
  height: 630,
  alt: 'AI Career Test — discover your next career direction',
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (slug === 'ai-career-test') {
    return {
      title: 'AI Career Test — Discover Your Next Career Path',
      description: 'Take a free 40-question career test across interests, personality, values, skills, and AI readiness.',
      alternates: { canonical: '/ai-career-test' },
      openGraph: {
        title: 'AI Career Test — Discover Your Next Career Path',
        description: 'Explore career directions with a free structured assessment.',
        url: '/ai-career-test',
        type: 'website',
        images: [socialImage],
      },
      twitter: {
        card: 'summary_large_image',
        title: 'AI Career Test — Discover Your Next Career Path',
        description: 'Explore career directions with a free structured assessment.',
        images: [socialImage],
      },
    };
  }
  const seo = seoPages[`/${slug}`];
  if (seo) {
    return {
      title: seo.title,
      description: seo.description,
      alternates: { canonical: `/${slug}` },
      openGraph: { title: seo.title, description: seo.description, url: `/${slug}`, type: 'website', images: [socialImage] },
      twitter: { card: 'summary_large_image', title: seo.title, description: seo.description, images: [socialImage] },
    };
  }
  const page = legalPages[slug];
  if (page) {
    return {
      title: page.title,
      description: page.desc,
      alternates: { canonical: `/${slug}` },
      openGraph: { title: page.title, description: page.desc, url: `/${slug}`, type: 'article', images: [socialImage] },
      twitter: { card: 'summary_large_image', title: page.title, description: page.desc, images: [socialImage] },
    };
  }
  return { title: 'Page Not Found', robots: { index: false, follow: false } };
}

export default async function SlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  if (slug === 'ai-career-test') {
    return (
      <main id="main">
        <section className="section">
          <div className="shell prose">
            <p className="eyebrow">Free 40-question assessment</p>
            <h1>AI Career Test</h1>
            <p className="muted page-intro">Explore career directions using your interests, personality, values, skills, and AI readiness. Get a free signal profile and practical options to research.</p>
            <Link className="btn btn-primary" href="/test">Start Free Career Test</Link>
          </div>
        </section>
        <section className="section">
          <div className="shell grid3">
            {[
              ['Four-dimensional profile', 'Compare interests, work style, values, and skills instead of relying on one personality label.'],
              ['Career directions to research', 'Use matches as evidence-led hypotheses, then validate them against real roles and environments.'],
              ['A practical next step', 'Turn your result into conversations, sample projects, and focused skill-building.'],
            ].map(([heading, text]) => <article className="panel result-card" key={heading}><h2>{heading}</h2><p className="muted">{text}</p></article>)}
          </div>
        </section>
        <FAQ />
        <FAQSchema />
      </main>
    );
  }

  const seo = seoPages[`/${slug}`];
  if (seo) {
    const pageSchema = {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: seo.h1,
      description: seo.description,
      url: `https://aicareertest.work/${slug}`,
      isPartOf: { '@type': 'WebSite', name: 'AI Career Test', url: 'https://aicareertest.work' },
    };
    return (
      <main id="main">
        <section className="section">
          <div className="shell prose">
            <p className="eyebrow">Free 40-question AI Career Test</p>
            <h1>{seo.h1}</h1>
            <h2>{seo.headline}</h2>
            <p className="muted page-intro">{seo.sub}</p>
            <Link className="btn btn-primary" href="/test">Start Free Career Test</Link>
            <p className="privacy-note">No payment required for your free result. Takes about 10 minutes.</p>
          </div>
        </section>
        <section className="section seo-explainer">
          <div className="shell grid3">
            <article className="panel result-card"><p className="eyebrow">Who it is for</p><h2>Start with your real question</h2><p>{seo.whoFor}</p></article>
            <article className="panel result-card"><p className="eyebrow">What you learn</p><h2>See patterns, not labels</h2><p>{seo.whatYouLearn}</p></article>
            <article className="panel result-card"><p className="eyebrow">How to use it</p><h2>Validate the direction</h2><p>{seo.howToUse}</p></article>
          </div>
        </section>
        <section className="section">
          <div className="shell prose">
            <h2>What the assessment considers</h2>
            <p>The test combines RIASEC-style interests, Big Five work-style signals, work values, practical skills, and AI readiness. No single score determines your result. The goal is to help you form better career questions and choose useful next experiments.</p>
            <h2>What it cannot decide for you</h2>
            <p className="muted">A short online assessment cannot know your finances, health, local job market, qualifications, family responsibilities, or every part of your experience. Use the result as a structured starting point and apply human judgment before making a major decision.</p>
            <Link className="btn btn-primary" href="/test">Explore my career directions</Link>
          </div>
        </section>
        <FAQ />
        <FAQSchema />
        <script type="application/ld+json">{JSON.stringify(pageSchema)}</script>
      </main>
    );
  }

  const page = legalPages[slug];
  if (page) {
    return (
      <main id="main" className="section">
        <article className="shell prose legal">
          <p className="eyebrow">Effective July 16, 2026</p>
          <h1>{page.title}</h1>
          <p>{page.desc}</p>
          <p className="muted">This policy is a practical service disclosure and is not legal advice.</p>
          {page.sections.map(([heading, paragraphs]) => (
            <section key={heading}>
              <h2>{heading}</h2>
              {paragraphs.map((text) => <p key={text}>{text}</p>)}
            </section>
          ))}
          <h2>Contact</h2>
          <p>Visit <Link href="/support">Support</Link> or email <a href="mailto:support@aicareertest.work">support@aicareertest.work</a>.</p>
        </article>
      </main>
    );
  }

  notFound();
}
