import type { Metadata } from 'next';
import Link from 'next/link';
import { AnalyticsEvent } from '@/components/AnalyticsEvent';
import { PricingCards } from '@/components/PricingCards';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { pageSchema, serializeStructuredData } from '@/lib/structured-data';

export const metadata: Metadata = publicPageMetadata({
  title: 'Career Toolkit Pricing — Reports and Resume Tools',
  description: 'Compare the free Career Toolkit, the $9.99 Full Career Report, and the $19.99 Resume Direction Pack. One-time prices include tax.',
  path: '/pricing',
  image: 'brand',
  withBrand: true,
});

export default async function Pricing({
  searchParams,
}: {
  searchParams: Promise<{ assessment_id?: string }>;
}) {
  const query = await searchParams;
  const schema = pageSchema({
    type: 'WebPage',
    name: 'Career Toolkit Pricing',
    description: 'Compare the free Career Toolkit and optional one-time paid reports and resume tools.',
    path: '/pricing',
  });
  return (
    <main id="main" className="public-v5-pricing-page">
      <script type="application/ld+json">{serializeStructuredData(schema)}</script>
      <AnalyticsEvent name="pricing_view" />
      <section className="section public-v5-pricing-hero">
        <div className="shell">
          <h1>Clear options. Start with the free test.</h1>
          <p>Take the 40-question assessment before deciding whether you need more detail.</p>
          <PricingCards assessmentId={query.assessment_id} />
        </div>
      </section>
      <section className="section public-v5-sample-report">
        <div className="shell public-v5-sample-panel">
          <div><p className="eyebrow">Preview before deciding</p><h2>See a sample report</h2><p>Review the report structure and level of detail before considering a purchase.</p><Link className="text-link" href="/report/sample">View sample report <span aria-hidden="true">→</span></Link></div>
          <div className="public-v5-sample-lines" aria-hidden="true"><strong>Career direction</strong><span /><span /><strong>Signal rationale</strong><span /><span /></div>
        </div>
      </section>
      <section className="section public-v5-pricing-final"><div className="shell"><h2>Ready to explore a clearer direction?</h2><p>Start free. Paid reports, builders, and private practice tools remain optional.</p><Link className="btn btn-primary" href="/test">Start the free test</Link></div></section>
      <section className="public-v5-pricing-disclosure"><div className="shell"><h2>Before you continue</h2><p>Report content is for self-exploration only. It is not a professional assessment, psychological diagnosis, or career advice. A paid order is created only after a secure provider-hosted checkout is completed and verified. Review the delivery and refund terms before purchasing.</p><p><Link href="/refund-policy">Read the Refund Policy</Link></p></div></section>
    </main>
  );
}
