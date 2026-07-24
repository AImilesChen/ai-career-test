import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { seoPages } from '@/lib/content';
import { FAQ, FAQSchema } from '@/components/FAQ';

type LegalPage = { title: string; desc: string; sections: Array<[string, string]> };
const legal: Record<string, LegalPage> = {
  privacy: {
    title: 'Privacy Policy', desc: 'How AI Career Test handles information.', sections: [
      ['Information we handle', 'We may handle account and login information supplied through Google OAuth, session and security information, assessment responses and results, restricted report-generation inputs, resume or job-description materials when you choose those features, reports and download records, purchase and entitlement records, support communications, security/error logs, and limited analytics information. Payment-card information is handled by Stripe; we do not intend to receive or store full card numbers.'],
      ['Purposes', 'Assessment, resume, job-description and career information can reveal personal circumstances. Please do not submit information you are not authorized to share. We use information to authenticate accounts, provide requested features, generate and deliver reports, operate purchases and refunds, prevent abuse, respond to support or deletion requests, and meet legal obligations.'],
      ['AI processing', 'For defined report-generation and Career Coach workflows, we may send only restricted aggregate inputs such as scores, strongest signals, career-match identifiers, locally mapped Coach intent codes and categorical score buckets through OpenRouter to OpenAI openai/gpt-4o-mini. We do not authorize raw assessment answers, account/session/order identifiers, resume/JD/employment/education/contact/export data, or raw free-text Coach messages for that model path. We do not state that every request has zero retention or that all providers and processes have identical retention controls.'],
      ['Service providers and transfers', 'We may use Cloudflare Workers, D1, R2 and Queues; Google OAuth; OpenRouter and OpenAI; Stripe; Resend; Adzuna; Plausible; Google Search Console; and Bing as described by the service. Providers may process data in locations other than yours. Their own terms and policies may apply.'],
      ['Retention and choices', 'Resume, job-description and source analysis data are retained for 30 days under the current product design. Application-layer report download URLs are valid for seven days. Other periods depend on the record, security needs and legal obligations and are not fixed here unless confirmed. Contact support@aicareertest.work to request access, correction, deletion, or information about applicable choices. Identity verification or limited lawful retention may apply.'],
      ['Cookies and minors', 'We use necessary session/security and OAuth-related technologies and currently intend Plausible cookieless analytics. See the Cookie Policy. We do not knowingly offer the service to children; if you believe a child supplied personal information, contact us.'],
    ],
  },
  terms: {
    title: 'Terms of Service', desc: 'Terms for using AI Career Test.', sections: [
      ['Service and accounts', 'The service provides an anonymous 40-question assessment and may provide results, reports, Resume Direction, ATS/Tailoring tools, Career Coach and Job Feed features. Google OAuth may be used for login. Keep account access secure, provide accurate information, and contact us about suspected unauthorized use.'],
      ['Purchases and entitlements', 'Free access is $0. One-time products are the Full Career Report ($9.99), Resume Direction Pack ($19.99), and a $10 add-on available only for a fulfilled Full purchase for the same user and assessment within 30 calendar days. Prices at checkout must include applicable taxes actually charged. There is no subscription, automatic renewal or periodic reset. Limits include one anonymous ATS scan; one Pack role/JD slot; three tailoring uses; three re-scans; five exports; and five Coach questions per assessment. Payments are not currently live.'],
      ['Acceptable use and user content', 'Do not misuse the service, bypass usage limits, interfere with security, submit unlawful content, impersonate others, submit content without rights, or use output to fabricate qualifications, employment history, legal, immigration or financial claims, or other material facts. You retain your rights in inputs and grant the limited permission needed to provide the requested service. Review outputs before use.'],
      ['AI, jobs and limitations', 'Outputs are informational tools and may be inaccurate, incomplete, biased or unsuitable. They are not employment, legal, immigration, financial, medical or professional advice and do not guarantee an interview, job, salary, visa, ATS outcome or other result. Job-feed content may be supplied by third parties.'],
      ['Intellectual property, termination and disputes', 'The service, branding and original materials are protected by applicable law. We may restrict access for breach, abuse, legal risk or security reasons. Nothing limits rights that cannot be limited under applicable law. Governing-law, venue and formal operator-address terms require owner and legal confirmation before publication.'],
      ['Disclaimers and liability', 'The service is provided on an “as available” basis to the extent permitted by law. To that extent, we disclaim warranties not expressly stated here. Nothing excludes liability that cannot legally be excluded.'],
    ],
  },
  'cookie-policy': {
    title: 'Cookie Policy', desc: 'Cookie and measurement information.', sections: [
      ['Necessary technologies', 'Necessary session and security technologies may keep the service functioning and protect accounts. Google OAuth may place or use related technologies when you choose to sign in. These are not used to create a cross-site advertising profile under the current scope.'],
      ['Cookieless measurement', 'We currently intend to use Plausible cookieless analytics for aggregate measurement. Google Search Console and Bing webmaster tools concern search and indexing. GA4, Microsoft Clarity and advertising pixels are not currently enabled. If comparable tracking is enabled, this Policy and consent controls will be updated first where required.'],
      ['Your controls', 'Most browsers let you manage cookies, but disabling necessary technologies can prevent login or core features from working. Contact support@aicareertest.work with questions.'],
    ],
  },
  'refund-policy': {
    title: 'Refund Policy', desc: 'Refund terms for one-time digital products.', sections: [
      ['One-time products', 'This policy applies to one-time digital purchases and does not create a subscription or recurring billing arrangement. Payment functionality remains unavailable until separately approved and activated.'],
      ['Generation failure and delivery', 'If report generation fails, the service may make up to three total attempts. If the final attempt fails, we will issue a full refund for that failed purchase. After a purchased report is generated and made available, refunds may be limited because the digital service has been delivered, except where required by applicable law.'],
      ['Revocation and requests', 'If a refund or chargeback is approved or required, related entitlement and download access may be revoked. If an original Full purchase is revoked, associated active or pending eligible add-ons should be refunded and revoked. Contact support with the order reference and account email if applicable; do not email card details.'],
    ],
  },
  disclaimer: {
    title: 'Disclaimer', desc: 'Important career and resume-tool limitations.', sections: [
      ['Informational tools', 'AI Career Test provides informational assessment, report, resume-support, ATS/Tailoring, Career Coach and job-feed tools. Results and AI-assisted output are not a substitute for professional judgment and may be incomplete, inaccurate or unsuitable.'],
      ['No outcome promise', 'We do not provide employment, recruiting, legal, immigration, financial, medical, mental-health or regulated professional advice. We do not guarantee jobs, interviews, compensation, admissions, visas, ATS outcomes or another career result. Check facts, tailor materials truthfully, and obtain qualified advice when needed.'],
      ['Third-party content', 'Job listings and related content may come from third parties, including Adzuna, and can change or become unavailable. References do not imply endorsement. Do not submit information you are not authorized to use.'],
    ],
  },
  'ai-policy': {
    title: 'AI Policy', desc: 'How AI-assisted processing is bounded.', sections: [
      ['Defined route', 'AI Career Test uses AI-assisted processing for defined report-generation and Career Coach functions. The current intended route is AI Career Test to OpenRouter to OpenAI openai/gpt-4o-mini. Report workflows send restricted aggregate assessment inputs; Coach workflows send only a locally mapped intent code, categorical aggregate score buckets and career-match identifiers.'],
      ['Prohibited model payloads', 'The model path must not receive raw 40-question answers, OAuth/email/session/order identifiers, resume or job-description source material, employment/education/contact/export data, or raw free-text Career Coach messages. A future mapping, provider, model or tool requires separate technical, privacy and legal review.'],
      ['Output and claim limits', 'AI output may be incorrect, incomplete, inconsistent or inappropriate. Users must review output and must not use the service to create false credentials, employment history, claims or material misrepresentations. The service does not promise suitability for an application, ATS, employer, visa or other decision.'],
      ['Retention claims', 'Provider agreements, no-training commitments, retention and ZDR routing are separate safeguards. Current evidence is limited and does not support a general promise of zero retention for all processing.'],
    ],
  },
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (slug === 'ai-career-test') return { title: 'AI Career Test — Discover Your Next Career Path', description: 'Explore career directions through interests, personality, values, and skills.', alternates: { canonical: '/ai-career-test' } };
  const seo = seoPages[`/${slug}` as keyof typeof seoPages];
  if (seo) return { title: seo.title, description: seo.description, alternates: { canonical: `/${slug}` }, openGraph: { title: seo.title, description: seo.description, url: `/${slug}`, type: 'website' }, twitter: { card: 'summary', title: seo.title, description: seo.description } };
  const page = legal[slug];
  if (page) return { title: page.title, description: page.desc, alternates: { canonical: `/${slug}` } };
  return { title: 'Page Not Found', robots: { index: false, follow: false } };
}

export default async function SlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug === 'ai-career-test') return <main id="main" className="section"><div className="shell prose"><h1>AI Career Test</h1><p className="muted">Explore career directions using your interests, personality, values, and skills.</p><Link className="btn btn-primary" href="/test">Start Free Career Test</Link></div><FAQ /><FAQSchema /></main>;
  const seo = seoPages[`/${slug}` as keyof typeof seoPages];
  if (seo) return <main id="main"><section className="section"><div className="shell prose"><p className="eyebrow">AI Career Test</p><h1>{seo.h1}</h1><h2>{seo.headline}</h2><p className="muted page-intro">{seo.sub}</p><Link className="btn btn-primary" href="/test">Start Free Career Test</Link></div></section><section className="section"><div className="shell grid3">{['Interests and work environments', 'Personality and work style', 'Values, skills, and practical next steps'].map((item) => <article className="panel result-card" key={item}><h2>{item}</h2><p className="muted">Build a structured view of your signals, then use it as a starting point for real-world exploration.</p></article>)}</div></section><FAQ /><FAQSchema /></main>;
  const page = legal[slug];
  if (page) return (
    <main id="main" className="legal-v5-page">
      <div className="shell legal-v5-shell">
        <nav className="legal-v5-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">{page.title}</span>
        </nav>
        <article className="legal-v5-article">
          <header className="legal-v5-header">
            <p className="eyebrow">Policies and transparency</p>
            <h1>{page.title}</h1>
            <p>{page.desc} AI Career Test is operated by an individual operator.</p>
            <span>Draft for independent legal review · Effective date pending approval</span>
          </header>
          <p className="legal-v5-intro">This page describes the current service scope. Product behavior and provider availability may change only with corresponding policy and implementation updates.</p>
          <div className="legal-v5-sections">
            {page.sections.map(([heading, text], index) => (
              <section id={`policy-${index + 1}`} key={heading}>
                <h2><span>{String(index + 1).padStart(2, '0')}</span>{heading}</h2>
                <p>{text}</p>
              </section>
            ))}
            <section id="policy-contact" className="legal-v5-contact">
              <h2><span>{String(page.sections.length + 1).padStart(2, '0')}</span>Contact</h2>
              <p>Email <a href="mailto:support@aicareertest.work">support@aicareertest.work</a>.</p>
            </section>
          </div>
        </article>
      </div>
    </main>
  );
  notFound();
}
