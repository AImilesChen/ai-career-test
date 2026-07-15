import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { seoPages } from '@/lib/content';
import { FAQ, FAQSchema } from '@/components/FAQ';

type LegalPage = { title: string; desc: string; sections: Array<[string, string]> };

const legal: Record<string, LegalPage> = {
  privacy: {
    title: 'Privacy Policy',
    desc: 'How AI Career Test handles information.',
    sections: [
      ['Information we handle', 'When connected, Google sign-in provides an account identifier, email address, name, and profile image. We may also handle test answers, score summaries, generated reports, purchase records, consent choices, and basic security logs. Card details stay with the payment provider and are not stored by this site.'],
      ['Purpose and retention', 'We use this information to authenticate accounts, create and deliver results, prevent misuse, support purchases, and respond to support requests. Test answers and generated reports are scheduled for deletion within 30 days unless a longer period is required for an active account, transaction record, security issue, or legal obligation.'],
      ['Your choices', 'You can reject optional analytics in the consent panel. Requests for access, correction, export, or deletion can be sent to support@aicareertest.work.'],
      ['Children and safety', 'This service is intended for people age 13 and older. Security controls include encrypted transport, secure account cookies, OAuth state and PKCE checks, and time-limited report links.'],
    ],
  },
  terms: {
    title: 'Terms of Service',
    desc: 'Terms for using AI Career Test.',
    sections: [
      ['Service description', 'AI Career Test provides structured career self-exploration based on interests, personality, values, and skills. Results are informational and should be considered alongside your circumstances and human judgment.'],
      ['Accounts and purchases', 'Google sign-in and paid report options work only when the secure service is connected. Paid options are one-time digital purchases with no automatic renewal. Prices shown include applicable tax. An order exists only after payment is confirmed by the payment provider.'],
      ['Responsible use', 'Do not misuse the service, impersonate others, interfere with security, probe protected systems, or use results as the sole basis for high-impact employment decisions.'],
    ],
  },
  'cookie-policy': {
    title: 'Cookie Policy',
    desc: 'Cookie and measurement information.',
    sections: [
      ['Essential storage', 'Essential browser storage preserves an unfinished answer draft, your consent choice, and secure session operation. These functions are needed to provide the requested service.'],
      ['Optional analytics', 'Plausible, Google Analytics 4, and Microsoft Clarity may measure visits only after you accept analytics. Google Analytics is configured with IP anonymization. Available providers depend on the site configuration.'],
      ['Change your choice', 'Clear the ai-career-test-consent-v1 item in browser storage to show the choice panel again, or contact support@aicareertest.work for help. Rejecting optional analytics does not prevent use of the test.'],
    ],
  },
  'refund-policy': {
    title: 'Refund Policy',
    desc: 'Refund terms for digital report options.',
    sections: [
      ['Digital products', 'The Full Career Report and Resume Direction Pack are one-time digital products. Purchases are generally final after a report is generated and made available, except where applicable law provides otherwise.'],
      ['Requests', 'If a paid report is not generated, is materially incomplete, or its link does not work, contact support@aicareertest.work within 7 days with the account email and transaction reference. Do not send card details.'],
    ],
  },
  disclaimer: {
    title: 'Disclaimer',
    desc: 'Important career exploration limitations.',
    sections: [
      ['Self-exploration only', 'Career matches, fit signals, roadmaps, resume themes, and AI-related observations are informational. They are not professional career, psychological, legal, financial, medical, or educational advice.'],
      ['Human judgment matters', 'No particular career, salary, employment, admission, or education outcome is promised. Consider your circumstances and consult a qualified professional for major decisions.'],
    ],
  },
  'ai-policy': {
    title: 'AI Policy',
    desc: 'How automated interpretation may be used.',
    sections: [
      ['Purpose', 'Automated scoring and, where configured, generative systems may organize test signals into readable career themes, fit explanations, and practical next steps.'],
      ['Limitations and data', 'Automated output can be inaccurate, incomplete, or unsuitable for your circumstances and does not replace human judgment. The service contract requires minimization of submitted data, access controls, and deletion according to the Privacy Policy.'],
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
  if (page) return <main id="main" className="section"><article className="shell prose legal"><p className="eyebrow">Effective July 15, 2026</p><h1>{page.title}</h1><p>{page.desc} This is a practical policy summary and not legal advice.</p>{page.sections.map(([heading, text]) => <section key={heading}><h2>{heading}</h2><p>{text}</p></section>)}<h2>Contact</h2><p>Email <a href="mailto:support@aicareertest.work">support@aicareertest.work</a>.</p></article></main>;
  notFound();
}
