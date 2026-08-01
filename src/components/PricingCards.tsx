import { TrackedLink } from '@/components/TrackedLink';

const plans = [
  {
    id: 'free', name: 'Free', price: '$0', promise: 'No payment required',
    desc: 'Start exploring your own career signals before deciding whether to buy.',
    features: ['40-question result', 'Top 5 starter matches', 'Resume Templates preview', '1 anonymous basic ATS scan'],
    cta: 'Start free career test', featured: false,
  },
  {
    id: 'report', name: 'Full Career Report', price: '$9.99', promise: 'Tax included · one-time purchase',
    desc: 'Unlock the complete fit explanation and assessment-based exploration support for one result.',
    features: ['Everything in Free', 'Full HTML/PDF career report', '30-day Career Growth plan', '5 Career Coach questions', 'Job Feed for matched career directions'],
    cta: 'Get the full report', featured: true,
  },
  {
    id: 'resume', name: 'Resume Direction Pack', price: '$19.99', promise: 'Tax included · one-time purchase',
    desc: 'Build application materials and prepare for interviews with private tools for one role direction after activating the included 90-day Career Growth plan.',
    features: ['Resume Builder from scratch', '7 ATS-friendly Resume Templates for different career stages', 'Cover Letter Builder', 'Interview Practice and private evidence notes', 'Text Mock Interviews', 'Negotiation Planner', '90-day Career Growth plan', 'ATS allowance: 1 role / JD slot · 3 tailoring uses · 3 re-scans · 5 ATS exports'],
    cta: 'Get the Resume Direction Pack', featured: false,
  },
] as const;

export function PricingCards({ assessmentId }: { assessmentId?: string }) {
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
            {plan.featured && <span className="public-v5-price-badge">Most popular</span>}
            <div className="public-v5-price-heading"><h2>{plan.name}</h2><strong>{plan.price}</strong><span>{plan.promise}</span></div>
            <p>{plan.desc}</p>
            <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
            <TrackedLink analyticsEvent="pricing_cta_click" analyticsProperties={{ plan: plan.id, destination: destination(plan.id), placement: 'pricing_card' }} className={plan.featured ? 'btn btn-primary' : 'btn btn-secondary'} href={destination(plan.id)}>{plan.cta}</TrackedLink>
          </article>
        ))}
      </section>
      <div className="public-v5-addon-note">
        <strong>Upgrade later for $10</strong>
        <span>Already bought the $9.99 Full Career Report? Within 30 days, add the Resume Direction Pack for $10 for the same user and assessment—your total stays $19.99. Activate the included 90-day Career Growth plan to use Resume Builder, three templates, Cover Letter Builder, private interview tools, and Negotiation Planner. The add-on also includes an ATS allowance of 1 role/JD slot, 3 tailoring uses, 3 re-scans, and 5 ATS exports. It adds no extra report or Career Coach quota.</span>
      </div>
      <p className="public-v5-purchase-note">One-time digital purchases. No subscription or automatic renewal. Displayed paid prices include applicable tax. Payments are not currently live.</p>
    </div>
  );
}
