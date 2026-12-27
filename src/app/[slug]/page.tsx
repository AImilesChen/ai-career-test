import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { seoPages } from '@/lib/content';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { trustPages } from '@/lib/trust-pages';
import { breadcrumbSchema, pageSchema, serializeStructuredData } from '@/lib/structured-data';

type LegalPage = { title: string; desc: string; sections: Array<[string, string]> };
const LEGAL_EFFECTIVE_DATE = 'Effective August 9, 2026';
const legal: Record<string, LegalPage> = {
  privacy: {
    title: 'Privacy Policy', desc: 'How AI Career Test handles information.', sections: [
      ['Information we handle', 'We may handle account and login information supplied through Google OAuth, session and security information, assessment responses and results, restricted report-generation inputs, resume or job-description materials when you choose those features, reports and download records, purchase and entitlement records, support communications, security/error logs, and limited analytics information. Payment-card information is handled by Stripe; we do not intend to receive or store full card numbers.'],
      ['Feedback submissions', 'When you use the Feedback form, we save the feedback type and message, an email address only if you choose to provide one, the current page path, submission time, and a basic browser and device category. Feedback may be submitted anonymously. Please do not include assessment answers, report content, payment information, passwords, or other sensitive information. We use feedback to investigate bugs, evaluate suggestions, respond when contact information is provided, and protect the service from abuse. We retain feedback only as long as reasonably needed for those purposes, unless longer retention is required for security, disputes, or law; you may request deletion through support@aicareertest.work.'],
      ['Purposes', 'Assessment, resume, job-description and career information can reveal personal circumstances. Please do not submit information you are not authorized to share. We use information to authenticate accounts, provide requested features, generate and deliver reports, operate purchases and refunds, prevent abuse, respond to support or deletion requests, and meet legal obligations.'],
      ['AI processing', 'For defined report-generation and Career Coach workflows, we may send restricted aggregate inputs such as scores, strongest signals, career-match identifiers, locally mapped Coach intent codes, categorical session-stage codes and categorical score buckets directly to the official DeepSeek API using deepseek-v4-pro with thinking disabled. For ATS resume tailoring that you explicitly start, we may send a minimized set of source resume passages and extracted job-requirement terms to the same official API; contact-like lines, raw files, account/session/order identifiers and export data are excluded from that model request. Returned suggestions are validated against cited source passages before display, but AI output may still be incomplete or unsuitable and must be reviewed by you. DeepSeek is a service provider and may process request data under its own API terms and policies; we do not promise zero provider retention. Other resume/JD data remains on our private Cloudflare service path and is not sent to the model.'],
      ['Service providers and transfers', 'We may use Cloudflare Workers, D1, R2 and Queues; Google OAuth; DeepSeek; Stripe; Resend; Adzuna; Plausible; Google Search Console; and Bing as described by the service. Providers may process data in locations other than yours. Their own terms and policies may apply.'],
      ['Retention and choices', 'Assessment answers and generated reports are retained for 30 days. Resume, job-description and source analysis data are retained for 30 days under the current product design. Career Coach session records are designed to expire after 30 days. Application-layer report download URLs are valid for seven days, and security and error logs are generally retained for 30 to 90 days. Purchase, refund, accounting, fraud-prevention and security records may be retained longer where required by law or reasonably necessary for those purposes. Contact support@aicareertest.work to request access, correction, deletion, or information about applicable choices. Identity verification or limited lawful retention may apply.'],
      ['Career Journey tools', 'If we make Career Journey tools available, we may handle the information you choose to provide for private interview practice, resume projects and confirmed evidence, job descriptions, cover letters, text interview sessions, negotiation planning, saved versions, exports, and a limited link to an existing action-plan item. These tools are private by default. We use this information to provide the requested tool, protect accounts, respond to rights requests, and meet legal obligations.'],
      ['Retention and deletion', 'Private Career Journey source content is designed to be deleted no later than 30 calendar days after it is created or last updated, unless a limited record must be retained for security, disputes, accounting, fraud prevention, or law. Export files are deleted no later than seven days after creation, and a download link is valid for no more than 15 minutes. You may request access, correction, export, or deletion through support@aicareertest.work. We may verify identity before acting.'],
      ['Private content boundary', 'We do not place your private answers, resume or job-description source material, offer details, compensation details, or negotiation text on public pages or in public share cards. Deleting a target job description removes that shared job-description source; saved work that refers to it may remain available only for its own stated retention period and will show that the target was removed.'],
      ['Cookies and age requirement', 'We use necessary session/security and OAuth-related technologies. Optional aggregate Plausible measurement loads only after analytics consent and does not receive account, assessment, resume, job-description, order, payment, or free-text content from our event contract. See the Cookie Policy. The service is intended only for people who are at least 18 years old. We do not knowingly collect personal information from children; if you believe a child supplied personal information, contact us.'],
    ],
  },
  terms: {
    title: 'Terms of Service', desc: 'Terms for using AI Career Test.', sections: [
      ['Service, eligibility and accounts', 'The service provides an anonymous 40-question assessment and may provide results, reports, Resume Direction, ATS/Tailoring tools, Career Coach and Job Feed features. You must be at least 18 years old to use the service. Google OAuth may be used for login. Keep account access secure, provide accurate information, and contact us about suspected unauthorized use.'],
      ['Career Pro subscription', 'Career Pro is $19.99 USD per month, tax included. It renews automatically until canceled. Manage renewal and billing in Membership. Cancel before the next renewal to keep access through the paid period without another charge. A qualifying $9.99 report bought on the same account within 30 days can reduce the first payment to $10. Existing report and coaching use carry over. Basic ATS resume scans and rechecks are free and unlimited. Each paid period includes 20 AI edits and 5 coaching sessions. Monthly usage does not roll over. One included report per account requires linking a completed assessment.'],
      ['Purchases and entitlements', 'Free access is $0. One-time products are the Full Career Report ($9.99) and Resume Direction Pack ($19.99). The Pack includes the Full Career Report benefits plus its stated application and interview tools. A $10 upgrade is available only for a fulfilled Full purchase for the same user and assessment within 30 calendar days; the original report, used Coach sessions, usage counters, and plan progress carry forward, the 90-day plan replaces the 30-day plan, and benefits are not duplicated. Prices at checkout must include applicable taxes actually charged. There is no subscription, automatic renewal or periodic reset. Limits include one anonymous ATS scan; four complete Pack ATS scans; three tailoring uses; five exports; and five structured Coach sessions per assessment. Each Pack ATS scan may use a different resume and an optional job description. A Coach session includes an opening message, up to one clarification, structured guidance, and one follow-up; it is counted only after initial guidance is generated and saved. Growth-plan timing begins on activation. Report PDF links expire after seven days and may be regenerated while report access remains active. Payments are not currently live.'],
      ['Career Journey tools', 'If offered, Career Journey tools are private, account-based tools and are subject to the applicable access conditions, usage limits, and service availability stated at the time of use. They do not create a subscription, recurring billing arrangement, or a promise of continued access beyond the applicable retention and access rules. We may restrict new creation, editing, generation, exports, and downloads after a refund, chargeback, security action, account deletion, or other lawful revocation.'],
      ['Truthful materials and private use', 'You are responsible for materials you submit and for confirming facts before using an output. Do not use the service to create false employment history, credentials, qualifications, compensation claims, or other material misrepresentations. A resume or cover-letter suggestion may be edited, accepted, or rejected by you; it is not a verification of any fact. Do not submit another person’s information unless you have the right to do so.'],
      ['Planning and interview support', 'Text interview feedback and negotiation-planning materials are informational drafts. They do not predict employment, interview, compensation, admission, visa, or another outcome, and they are not employment, legal, immigration, tax, financial, or other professional advice.'],
      ['Acceptable use and user content', 'Do not misuse the service, bypass usage limits, interfere with security, submit unlawful content, impersonate others, submit content without rights, or use output to fabricate qualifications, employment history, legal, immigration or financial claims, or other material facts. You retain your rights in inputs and grant the limited permission needed to provide the requested service. Review outputs before use.'],
      ['AI, jobs and limitations', 'Outputs are informational tools and may be inaccurate, incomplete, biased or unsuitable. They are not employment, legal, immigration, financial, medical or professional advice and do not guarantee an interview, job, salary, visa, ATS outcome or other result. Job-feed content may be supplied by third parties.'],
      ['Intellectual property, termination and disputes', 'The service, branding and original materials are protected by applicable law. We may restrict access for breach, abuse, legal risk or security reasons. To the extent permitted by law, these Terms and disputes concerning the service are governed by the laws applicable at the operator’s location. This does not limit mandatory consumer-protection rights that apply where you live or any rights that cannot legally be limited.'],
      ['Disclaimers and liability', 'The service is provided on an “as available” basis to the extent permitted by law. To that extent, we disclaim warranties not expressly stated here. Nothing excludes liability that cannot legally be excluded.'],
    ],
  },
  'cookie-policy': {
    title: 'Cookie Policy', desc: 'Cookie and measurement information.', sections: [
      ['Necessary technologies', 'Necessary session and security technologies may keep the service functioning and protect accounts. Google OAuth may place or use related technologies when you choose to sign in. These are not used to create a cross-site advertising profile under the current scope.'],
      ['Optional aggregate measurement', 'Plausible analytics is used only after you accept analytics measurement. The event contract excludes account/session/order/assessment identifiers, email, name, resume or job-description content, test answers, payment information, and free text. Google Search Console and Bing webmaster tools concern search and indexing. GA4, Microsoft Clarity and advertising pixels are not currently enabled. If comparable tracking is enabled, this Policy and consent controls will be updated first where required.'],
      ['Private workspace information', 'A Career Journey preference or private-workspace setting is an account record, not an advertising cookie. Necessary session and login technologies remain separate from any optional analytics technology. If we activate a new analytics, replay, advertising, or comparable tracking technology, we will update this Policy and apply required consent controls before activation.'],
      ['Your controls', 'You can accept or decline optional analytics in the site consent control. Declining optional analytics does not disable the career test or public content; disabling necessary browser storage can prevent login or core features from working. Contact support@aicareertest.work with questions.'],
    ],
  },
  'refund-policy': {
    title: 'Refund Policy', desc: 'Refund terms for digital products and Career Pro.', sections: [
      ['Career Pro', 'Cancel renewal in Membership to prevent the next monthly charge. Cancellation preserves access through the paid period. For a duplicate or incorrect charge or a delivery issue, contact support with the order reference. A cancellation request and a refund request are handled separately. Statutory rights are unaffected.'],
      ['One-time products', 'This policy applies to the Full Career Report, Resume Direction Pack, and eligible upgrades sold as one-time digital purchases. They do not create a subscription, recurring charge, or automatic renewal. Displayed paid prices include applicable tax.'],
      ['Automatic refunds', 'Report generation may make up to three total attempts. If the final generation attempt fails, we will issue a full refund for that failed purchase to the original payment method. Provider and bank processing times may apply.'],
      ['When the service is delivered', 'A purchased report is considered delivered when it has been generated and made available for secure online viewing or PDF download. Not opening the report or not downloading the PDF does not by itself mean the service was undelivered. Refunds for delivered digital services may be limited, except where required by applicable law.'],
      ['Refund review requests', 'Duplicate charges, incorrect fulfillment, inability to access the purchased service, and other exceptional requests may be reviewed individually. Contact support@aicareertest.work with the account email, order reference, product, and reason. Do not send passwords, card details, or secure report links. Submitting a request does not mean a refund has been approved.'],
      ['After approval', 'If a refund or chargeback is approved or required, the related entitlement, online report, and PDF download access may be revoked. If an original Full Career Report purchase is revoked, associated active or pending eligible upgrades should also be refunded and revoked where applicable. Limited transaction and security records may be retained for disputes, accounting, fraud prevention, or law.'],
      ['Career Journey access after a payment event', 'Where a Career Journey capability is connected to an eligible one-time entitlement, an approved or required refund or a chargeback may end related creation, editing, generation, export, and download access. Refund limits for delivered digital services may apply based on the service actually provided, except where required by applicable law. A support request is not an automatic refund decision. We may keep limited transaction and security records where needed for disputes, accounting, fraud prevention, or law.'],
    ],
  },
  disclaimer: {
    title: 'Disclaimer', desc: 'Important career and resume-tool limitations.', sections: [
      ['Informational tools', 'AI Career Test provides informational assessment, report, resume-support, ATS/Tailoring, Career Coach and job-feed tools. Results and AI-assisted output are not a substitute for professional judgment and may be incomplete, inaccurate or unsuitable.'],
      ['No outcome promise', 'We do not provide employment, recruiting, legal, immigration, financial, medical, mental-health or regulated professional advice. We do not guarantee jobs, interviews, compensation, admissions, visas, ATS outcomes or another career result. Check facts, tailor materials truthfully, and obtain qualified advice when needed.'],
      ['Career Journey materials', 'Career information, interview-preparation material, resume or cover-letter drafts, text interview feedback, and negotiation-planning materials are informational aids. They may be incomplete, inaccurate, or unsuitable for a particular situation. You should review your circumstances and materials independently before relying on them. We do not represent that use of these materials will produce an interview, employment, compensation, visa, admission, or another result.'],
      ['Third-party content', 'Job listings and related content may come from third parties, including Adzuna, and can change or become unavailable. References do not imply endorsement. Do not submit information you are not authorized to use.'],
    ],
  },
  'ai-policy': {
    title: 'AI Policy', desc: 'How AI-assisted processing is bounded.', sections: [
      ['Defined route', 'AI Career Test uses AI-assisted processing for defined report-generation and Career Coach functions. The current intended route is AI Career Test directly to the official DeepSeek API using deepseek-v4-pro with thinking disabled and no OpenRouter or OpenAI fallback. Report workflows send restricted aggregate assessment inputs; Coach workflows send only locally mapped intent and session-stage codes, categorical aggregate score buckets and career-match identifiers.'],
      ['Prohibited model payloads', 'The model path must not receive raw 40-question answers, OAuth/email/session/order identifiers, resume or job-description source material, employment/education/contact/export data, or raw free-text Career Coach messages. A future mapping, provider, model or tool requires separate technical, privacy and legal review.'],
      ['Output and claim limits', 'AI output may be incorrect, incomplete, inconsistent or inappropriate. Users must review output and must not use the service to create false credentials, employment history, claims or material misrepresentations. The service does not promise suitability for an application, ATS, employer, visa or other decision.'],
      ['Retention claims', 'Provider agreements, no-training commitments, retention and ZDR routing are separate safeguards. Current evidence is limited and does not support a general promise of zero retention for all processing.'],
      ['Career Journey', 'Career Journey tools do not use an AI model for private resume, job-description, answer, offer, compensation, negotiation, or private-reflection text unless a separate technical, privacy, and legal review approves a specific workflow before release. Until then, those materials must not be sent through a model route. Any later approved workflow must use the exact approved provider, endpoint, data category, and fail-closed controls, and must not enable web search, plugins, external tools, or an unapproved fallback for private content.'],
    ],
  },
};

const careerTestFaq = [
  { q: 'What does the assessment consider?', a: 'It combines RIASEC interests, Big Five personality signals, work values, practical strengths, and AI-era preferences. These dimensions provide several perspectives rather than reducing you to one label.' },
  { q: 'How should I use my results?', a: 'Treat the matches as hypotheses to investigate. Compare daily work, entry paths, skill requirements, and trade-offs, then test promising directions through conversations, projects, courses, or applications.' },
  { q: 'Will the results tell me the one right job?', a: 'No. The assessment supports self-exploration and does not provide professional advice, predict outcomes, or guarantee that a role will suit you. Your circumstances and real-world evidence still matter.' },
  { q: 'What can I do after reviewing my matches?', a: 'You can explore reviewed career profiles, inspect a sample report, create a practical action plan when eligible, or review your current resume against a target job description.' },
] as const;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (slug === 'ai-career-test') return publicPageMetadata({ title: 'AI Career Test — Explainable Career Directions', description: 'Explore career directions through interests, personality signals, values, strengths, and practical work preferences.', path: '/ai-career-test', image: 'career' });
  const seo = seoPages[`/${slug}` as keyof typeof seoPages];
  if (seo) return publicPageMetadata({ title: seo.title, description: seo.description, path: `/${slug}`, image: 'career' });
  const trust = trustPages[slug as keyof typeof trustPages];
  if (trust) return publicPageMetadata({ title: trust.title, description: trust.description, path: `/${slug}`, image: slug === 'methodology' ? 'career' : 'brand', withBrand: slug !== 'about' });
  const page = legal[slug];
  if (page) return publicPageMetadata({ title: page.title, description: page.desc, path: `/${slug}`, image: 'brand', withBrand: true });
  return { title: 'Page Not Found', robots: { index: false, follow: false } };
}

export default async function SlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug === 'ai-career-test') return <main id="main">
    <script type="application/ld+json">{serializeStructuredData(pageSchema({ type: 'WebPage', name: 'AI Career Test for Explainable Directions', description: 'Explore career directions through interests, personality signals, values, strengths, and practical work preferences.', path: '/ai-career-test' }))}</script>
    <section className="section"><div className="shell prose"><p className="eyebrow">Structured self-exploration</p><h1>AI Career Test for Explainable Directions</h1><p className="muted page-intro">Organize interests, work values, personality signals, strengths, and work-style preferences into directions you can investigate—not a diagnosis or prediction.</p><Link className="btn btn-primary" href="/test">Start Free Career Test</Link></div></section>
    <section className="section"><div className="shell prose"><h2>What the result can explain</h2><p>Your free result connects answer patterns to starter career matches and names the signals behind them. It can help you form better research questions; it cannot know your complete history, local labor market, qualifications, health, finances, or personal constraints.</p><h2>How to compare a direction</h2><p>Review the daily work, skill expectations, entry paths, and trade-offs against your real experience. Keep directions that deserve investigation and reject those whose work does not fit your needs.</p><h2>A practical example</h2><p>If analytical problem-solving and structured work both appear strongly, data-oriented directions may surface. Treat that as a prompt to compare real tasks and requirements—not proof that one role is right for you.</p><p><Link href="/careers">Compare reviewed career paths</Link>, inspect the <Link href="/report/sample">sample report</Link>, or use the <Link href="/ats-resume-checker">basic ATS resume scan</Link> when application materials become relevant.</p></div></section>
    <FAQ items={careerTestFaq} title="Questions about the AI career test" /><FAQSchema items={careerTestFaq} />
  </main>;
  const seo = seoPages[`/${slug}` as keyof typeof seoPages];
  if (seo) return <main id="main">
    <script type="application/ld+json">{serializeStructuredData(pageSchema({ type: 'WebPage', name: seo.h1, description: seo.description, path: `/${slug}` }))}</script>
    <section className="section"><div className="shell prose"><p className="eyebrow">AI Career Test</p><h1>{seo.h1}</h1><h2>{seo.headline}</h2><p className="muted page-intro">{seo.sub}</p><Link className="btn btn-primary" href="/test">Start Free Career Test</Link></div></section>
    <section className="section"><div className="shell prose">{seo.sections.map((section) => <section key={section.heading}><h2>{section.heading}</h2><p>{section.body}</p></section>)}</div></section>
    <section className="section"><div className="shell prose"><h2>A practical example</h2><p>{seo.example}</p><h2>Useful next steps</h2><ol>{seo.nextSteps.map((step) => <li key={step}>{step}</li>)}</ol><p><Link href="/careers">Compare reviewed career paths</Link>, inspect the <Link href="/report/sample">sample report</Link>, or use the <Link href="/ats-resume-checker">basic ATS resume scan</Link> when application materials become relevant.</p></div></section>
    <FAQ items={seo.faq} title={`Questions about ${seo.h1}`} /><FAQSchema items={seo.faq} />
  </main>;
  const trust = trustPages[slug as keyof typeof trustPages];
  if (trust) return (
    <main id="main" className="legal-v5-page">
      <script type="application/ld+json">{serializeStructuredData([
        pageSchema({ type: slug === 'about' ? 'AboutPage' : 'WebPage', name: trust.title, description: trust.description, path: `/${slug}` }),
        breadcrumbSchema([{ name: 'Home', path: '/' }, { name: trust.title, path: `/${slug}` }]),
      ])}</script>
      <div className="shell legal-v5-shell">
        <nav className="legal-v5-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">{trust.title}</span>
        </nav>
        <article className="legal-v5-article">
          <header className="legal-v5-header">
            <p className="eyebrow">{trust.eyebrow}</p>
            <h1>{trust.title}</h1>
            <p>{trust.intro}</p>
            <span>{trust.updated}</span>
          </header>
          <div className="legal-v5-sections">
            {trust.sections.map((section, index) => (
              <section id={`trust-${index + 1}`} key={section.heading}>
                <h2><span>{String(index + 1).padStart(2, '0')}</span>{section.heading}</h2>
                {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                {section.bullets && <ul>{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>}
              </section>
            ))}
            {slug === 'methodology' && <section id="data-sources">
              <h2>Assessment data and permissions</h2>
              <p>AI Career Test adapted 17 activity prompts from the <a href="https://ipip.ori.org/newORVISKey.htm">Oregon Vocational Interest Scales</a> and five work-style prompts from the <a href="https://ipip.ori.org/newBigFive5broadKey.htm">Big-Five Factor Markers</a>. The <a href="https://ipip.ori.org/">International Personality Item Pool</a> publishes these items in the public domain. We wrote the other 18 prompts. Our grouping, abbreviated questionnaire and scoring are our own.</p>
              <p>Includes modified information from the <a href="https://www.onetcenter.org/database.html">O*NET® 31.1 Database</a> by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA), used under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. AI Career Test filtered and joined the files, rescaled ratings and created its own comparisons. USDOL/ETA has not approved, endorsed, or tested these modifications. O*NET® is a trademark of USDOL/ETA.</p>
              <p>Our resume checker filters and normalizes O*NET® 31.1 Software Skills examples and adds local aliases. <a href="/licenses/ats/notices.txt">Resume checker licenses and attribution</a></p>
            </section>}
            <section id="trust-related" className="legal-v5-contact">
              <h2><span>{String(trust.sections.length + 1).padStart(2, '0')}</span>Related information</h2>
              <p>Read the <Link href="/ai-policy">AI Policy</Link>, <Link href="/privacy">Privacy Policy</Link>, <Link href="/disclaimer">Disclaimer</Link>, or <Link href="/support">contact support</Link>.</p>
            </section>
          </div>
        </article>
      </div>
    </main>
  );
  const page = legal[slug];
  if (page) return (
    <main id="main" className="legal-v5-page">
      <script type="application/ld+json">{serializeStructuredData([
        pageSchema({ type: 'WebPage', name: page.title, description: page.desc, path: `/${slug}` }),
        breadcrumbSchema([{ name: 'Home', path: '/' }, { name: page.title, path: `/${slug}` }]),
      ])}</script>
      <div className="shell legal-v5-shell">
        <nav className="legal-v5-breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">{page.title}</span>
        </nav>
        <article className="legal-v5-article">
          <header className="legal-v5-header">
            <p className="eyebrow">Policies and transparency</p>
            <h1>{page.title}</h1>
            <p>{page.desc} AI Career Test is operated by an individual operator.</p>
            <span>{slug === 'privacy' ? 'Effective August 21, 2026' : LEGAL_EFFECTIVE_DATE}</span>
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
              <p>Email <a href="mailto:support@aicareertest.work">support@aicareertest.work</a>. Operator contact details required for a valid legal request can be obtained through support@aicareertest.work.</p>
            </section>
          </div>
        </article>
      </div>
    </main>
  );
  notFound();
}
