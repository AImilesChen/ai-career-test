import { PlanOptions } from './PlanOptions';
import Link from 'next/link';
import { TrackedLink } from '@/components/TrackedLink';

const plans = [
  {
    id: 'free', name: 'Free', price: '$0', promise: 'No payment required',
    desc: 'Start exploring your own career signals before deciding whether to buy.',
    features: ['40-question result', 'Top 5 starter matches', 'Resume Templates preview', 'Unlimited free ATS resume checks'],
    cta: 'Start free career test', featured: false, badge: null,
  },
  {
    id: 'report', name: 'Full Career Report', price: '$9.99', promise: 'Tax included · one-time purchase',
    desc: 'Unlock the complete fit explanation and assessment-based exploration support for one result.',
    features: ['Everything in Free', 'Read your career report online and download the PDF', 'Save your PDF within 30 days of delivery', '30-day Career Growth plan', '5 structured Career Coach sessions', 'Each session: opening, up to one clarification, guidance, and one follow-up', 'Job Feed for matched career directions'],
    cta: 'Get the full report', featured: true, badge: 'For career clarity',
  },
  {
    id: 'resume', name: 'Resume Direction Pack', price: '$19.99', promise: 'Tax included · one-time purchase',
    desc: 'Use ATS credits after purchase. Private application and interview tools unlock after activating the included 90-day Career Growth plan.',
    features: ['Everything in Full Career Report', 'Read your career report online and download the PDF', 'Save your PDF within 30 days of delivery', '5 structured Career Coach sessions', 'Job Feed for matched career directions', 'Resume Builder from scratch', '12 selectable ATS-friendly layouts built from 7 core templates', 'Cover Letter Builder', 'Interview Practice and private evidence notes', 'Text Mock Interviews', 'Negotiation Planner', '90-day Career Growth plan', 'ATS allowance: 4 complete ATS scans · 3 tailoring uses · 5 ATS exports'],
    cta: 'Get the Resume Direction Pack', featured: false, badge: 'For active job search',
  },
] as const;

export function PricingCards({ assessmentId,pro=false }: { pro?:boolean; assessmentId?: string }) {
  if(pro)return <PlanOptions assessmentId={assessmentId}/>;
  const destination = (id: (typeof plans)[number]['id']) => {
    if (id === 'free') return '/test';
    return assessmentId
      ? `/checkout?plan=${id}&assessment_id=${encodeURIComponent(assessmentId)}`
      : `/test?plan=${id}`;
  };

  return (
    <div className="public-v5-pricing-options">
      <section className="public-v5-pricing-grid" aria-label="Report options">
        {plans.map((plan) => (
          <article className={plan.featured ? 'public-v5-price-card public-v5-price-featured' : 'public-v5-price-card'} key={plan.id}>
            {plan.badge && <span className="public-v5-price-badge">{plan.badge}</span>}
            <div className="public-v5-price-heading"><h2>{plan.name}</h2><strong>{plan.price}</strong><span>{plan.promise}</span></div>
            <p>{plan.desc}</p>
            <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            <TrackedLink analyticsEvent="pricing_cta_click" analyticsProperties={{ plan: plan.id, destination: destination(plan.id), placement: 'pricing_card' }} className={plan.featured ? 'btn btn-primary' : 'btn btn-secondary'} href={destination(plan.id)}>{plan.cta}</TrackedLink>
          </article>
        ))}
      </section>
      <><div className="public-v5-addon-note">
        <div>
          <strong>Already bought the $9.99 Full Career Report?</strong>
          <span>Upgrade within 30 days for $10. Your total stays $19.99 and your existing report, Coach usage, and plan progress carry forward. The 90-day plan replaces the 30-day plan; benefits and quotas are not duplicated.</span>
        </div>
        <TrackedLink analyticsEvent="pricing_cta_click" analyticsProperties={{ plan: 'report_to_resume_addon', destination: '/workspace?tab=reports', placement: 'pricing_upgrade_note' }} className="btn btn-secondary" href="/workspace?tab=reports">Check upgrade eligibility</TrackedLink>
      </div>
      <p className="public-v5-purchase-note">One-time digital purchases. No subscription or automatic renewal. Displayed paid prices include applicable tax. Once your report is generated and made available online, the digital service is considered delivered; not downloading the PDF does not by itself make the purchase undelivered. Final report-generation failures are refunded automatically, while other requests are reviewed under the <Link href="/refund-policy">Refund Policy</Link>. Growth-plan timing begins on activation. Report PDF links expire after 7 days and can be regenerated while report access remains active. Template comparison is free; private builders and exports require Google sign-in, verified Resume Direction Pack access, and activation of its included 90-day plan.</p></>
    </div>
  );
}
