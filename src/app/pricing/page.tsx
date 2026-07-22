import type { Metadata } from 'next';
import { AnalyticsEvent } from '@/components/AnalyticsEvent';
import { PricingCards } from '@/components/PricingCards';

export const metadata: Metadata = {
  title: 'Career Report Pricing — One-Time Options',
  description: 'Compare one-time AI Career Test report options from $9.99, tax included.',
  alternates: { canonical: '/pricing' },
};

export default async function Pricing({
  searchParams,
}: {
  searchParams: Promise<{ assessment_id?: string }>;
}) {
  const query = await searchParams;
  return (
    <main id="main">
      <AnalyticsEvent name="pricing_view" />
      <section className="section">
        <div className="shell">
          <p className="eyebrow">Simple one-time pricing</p>
          <h1>Choose how far you want to explore</h1>
          <p className="muted">Start the 40-question test free. Select a paid digital report only if you want more depth.</p>
          <PricingCards assessmentId={query.assessment_id} />
        </div>
      </section>
      <section className="section">
        <div className="shell prose">
          <h2>Before you continue</h2>
          <p>Report content is for self-exploration only. It is not a professional assessment, psychological diagnosis, or career advice. Paid checkout opens only through a secure provider-hosted session; if the service is unavailable, no order is created.</p>
        </div>
      </section>
    </main>
  );
}
