import type { Metadata } from 'next';
import Link from 'next/link';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { AccessBadges } from '@/components/AccessBadges';
import { HomepageSections } from '@/components/HomepageSections';
import { SignalNavigator } from '@/components/SignalNavigator';
import { TrackedLink } from '@/components/TrackedLink';
import { careerTestGuides } from '@/lib/career-test-guides';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { serializeStructuredData, webApplicationSchema } from '@/lib/structured-data';

export const metadata: Metadata = publicPageMetadata({
  title: 'Free Career Test — Explore Your Career Direction',
  description: 'Take a free career test to explore your interests, work style, values, strengths, and practical career directions in about 10 minutes.',
  path: '/',
  image: 'career',
});

const homeFaq = [
  { q: 'What does the free career test measure?', a: 'It considers RIASEC interests, Big Five personality signals, work values, practical strengths, and AI-era preferences. The result is a structured starting point for exploration, not a professional assessment or a prediction.' },
  { q: 'Is the career test free?', a: 'You can answer all 40 questions and review starter career matches with a basic summary for free. Optional expanded reports are separate one-time purchases.' },
  { q: 'How long does the assessment take?', a: 'Most people can complete the 40 focused questions in about 10 minutes. Take enough time to choose the answer that best reflects your usual preferences.' },
  { q: 'Can I check my resume after exploring career directions?', a: 'Yes. The Career Toolkit includes one anonymous basic ATS resume scan, ATS-friendly template previews, and private resume tools with their access requirements shown before you open them.' },
] as const;

export default function Home() {
  const applicationSchema = webApplicationSchema({
    name: 'Free Career Test',
    description: 'A free 40-question career self-exploration tool covering interests, work style, values, strengths, and practical career directions.',
    path: '/',
    offer: { price: '0.00', priceCurrency: 'USD', description: 'Free 40-question assessment and starter result' },
  });
  return (
    <main id="main" className="public-v5-home">
      <script type="application/ld+json">{serializeStructuredData(applicationSchema)}</script>
      <section className="section public-v5-hero">
        <div className="shell public-v5-hero-grid">
          <div className="public-v5-hero-copy">
            <p className="eyebrow">About 10 minutes · Free to start</p>
            <h1>Free Career Test to Find a Direction That Fits You</h1>
            <p className="muted public-v5-hero-intro">
              Explore your interests, work style, values, and AI-era skills. See explainable career matches and practical next steps.
            </p>
            <div className="public-v5-hero-actions">
              <Link className="btn btn-primary" href="/test">Start Free Career Test</Link>
              <Link className="btn btn-secondary" href="/report/sample" prefetch={false}>See a sample report</Link>
            </div>
            <nav className="public-v5-hero-shortcuts" aria-label="Free career resources">
              <TrackedLink analyticsEvent="free_resource_click" analyticsProperties={{ destination: '/careers', placement: 'home_hero' }} href="/careers" prefetch={false}><span><strong>Explore Careers</strong><small>Compare reviewed career paths</small></span><AccessBadges free /></TrackedLink>
              <TrackedLink analyticsEvent="free_resource_click" analyticsProperties={{ destination: '/interview-prep', placement: 'home_hero' }} href="/interview-prep" prefetch={false}><span><strong>Interview Prep</strong><small>Prepare answers with reviewed guides</small></span><AccessBadges free /></TrackedLink>
              <TrackedLink analyticsEvent="free_resource_click" analyticsProperties={{ destination: '/resume-templates', placement: 'home_hero' }} href="/resume-templates" prefetch={false}><span><strong>Resume Templates</strong><small>Compare 12 layouts built from 7 core templates</small></span><AccessBadges free /></TrackedLink>
            </nav>
            <p className="muted public-v5-hero-note">No signup required to start. Self-exploration only; not a professional assessment or career advice.</p>
          </div>
          <figure className="public-v5-visual"><SignalNavigator /><figcaption>Interactive example · A qualifying report purchase unlocks your personal plan</figcaption></figure>
        </div>
      </section>

      <section className="section" aria-labelledby="home-career-test-definition">
        <div className="shell prose">
          <p className="eyebrow">A structured starting point</p>
          <h2 id="home-career-test-definition">What is an AI career test?</h2>
          <p>An AI career test helps you organize signals from your interests, work style, values, and strengths into career directions you can investigate. This free assessment combines established career frameworks with explainable AI-era skill preferences; it does not label you or promise one correct job.</p>
          <p>Use your starter matches to <Link href="/careers">compare reviewed career paths</Link>, open the <Link href="/report/sample">sample report</Link> to see the level of detail, or use the <Link href="/ats-resume-checker">ATS resume checker</Link> when you are ready to review application materials.</p>
        </div>
      </section>

      <section className="section career-test-guides" aria-labelledby="career-test-guides-title">
        <div className="shell">
          <p className="eyebrow">Before, during, and after</p>
          <h2 id="career-test-guides-title">Career Test Guides</h2>
          <p className="muted career-test-guides-intro">Choose the guide that matches where you are: before, during, or after your career test.</p>
          <div className="grid3 career-guide-grid">
            {careerTestGuides.map((guide) => (
              <Link aria-label={`${guide.h1} — Read guide`} className="panel result-card career-guide-card" href={`/resources/career-test/${guide.slug}`} key={guide.slug}>
                <article>
                  <p className="eyebrow">{guide.stage}</p>
                  <h3>{guide.h1}</h3>
                  <p className="muted">{guide.description}</p>
                  <span className="career-guide-card-cta">Read guide <span className="career-guide-card-arrow" aria-hidden="true">→</span></span>
                </article>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <HomepageSections>
        <FAQ items={homeFaq} />
      </HomepageSections>
      <FAQSchema items={homeFaq} />
    </main>
  );
}
