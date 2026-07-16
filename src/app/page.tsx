import Link from 'next/link';
import { FAQ, FAQSchema } from '@/components/FAQ';
import { HomepageSections } from '@/components/HomepageSections';
import { SignalNavigator } from '@/components/SignalNavigator';

export const metadata = { alternates: { canonical: '/' } };

export default function Home() {
  return (
    <main id="main">
      <section className="section home-hero">
        <div className="shell home-hero-grid">
          <div className="home-hero-copy">
            <p className="eyebrow">About 10 minutes · Free to start</p>
            <h1>AI Career Test</h1>
            <h2>Find a career direction that actually fits you</h2>
            <p className="muted home-hero-intro">
              Explore your interests, work style, values, and AI-era skills. See explainable career matches and practical next steps.
            </p>
            <div className="home-hero-actions">
              <Link className="btn btn-primary" href="/test">Start Free Career Test</Link>
              <Link className="btn btn-secondary" href="/report/sample">See a sample report</Link>
            </div>
            <p className="muted home-hero-note">No signup required to start. Self-exploration only; not a professional assessment or career advice.</p>
          </div>
          <SignalNavigator />
        </div>
      </section>

      <HomepageSections>
        <FAQ />
      </HomepageSections>
      <FAQSchema />
    </main>
  );
}
