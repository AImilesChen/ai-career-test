import Link from 'next/link';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { AccessBadges } from '@/components/AccessBadges';
import { HomepageSections } from '@/components/HomepageSections';
import { SignalNavigator } from '@/components/SignalNavigator';
import { TrackedLink } from '@/components/TrackedLink';

export const metadata = { alternates: { canonical: '/' } };

export default function Home() {
  return (
    <main id="main" className="public-v5-home">
      <section className="section public-v5-hero">
        <div className="shell public-v5-hero-grid">
          <div className="public-v5-hero-copy">
            <p className="eyebrow">About 10 minutes · Free to start</p>
            <h1>Find a career direction that actually fits you</h1>
            <p className="muted public-v5-hero-intro">
              Explore your interests, work style, values, and AI-era skills. See explainable career matches and practical next steps.
            </p>
            <div className="public-v5-hero-actions">
              <Link className="btn btn-primary" href="/test">Start Free Career Test</Link>
              <Link className="btn btn-secondary" href="/report/sample">See a sample report</Link>
            </div>
            <nav className="public-v5-hero-shortcuts" aria-label="Free career resources">
              <TrackedLink analyticsEvent="free_resource_click" analyticsProperties={{ destination: '/careers', placement: 'home_hero' }} href="/careers"><span><strong>Explore Careers</strong><small>Compare reviewed career paths</small></span><AccessBadges free /></TrackedLink>
              <TrackedLink analyticsEvent="free_resource_click" analyticsProperties={{ destination: '/interview-prep', placement: 'home_hero' }} href="/interview-prep"><span><strong>Interview Prep</strong><small>Prepare answers with reviewed guides</small></span><AccessBadges free /></TrackedLink>
              <TrackedLink analyticsEvent="free_resource_click" analyticsProperties={{ destination: '/resume-templates', placement: 'home_hero' }} href="/resume-templates"><span><strong>Resume Templates</strong><small>Preview three supported layouts</small></span><AccessBadges free /></TrackedLink>
            </nav>
            <p className="muted public-v5-hero-note">No signup required to start. Self-exploration only; not a professional assessment or career advice.</p>
          </div>
          <figure className="public-v5-visual"><SignalNavigator /><figcaption>Interactive example · A qualifying report purchase unlocks your personal plan</figcaption></figure>
        </div>
      </section>

      <HomepageSections>
        <FAQ />
      </HomepageSections>
      <FAQSchema />
    </main>
  );
}
