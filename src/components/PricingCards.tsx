import Link from 'next/link';

const plans = [
  {
    id: 'free', name: 'Free', price: '$0', promise: 'No payment required',
    desc: 'Complete the assessment and keep the essential starting point.',
    features: ['40-question result', 'Top 5 matches', 'Simplified action path', '1 anonymous basic ATS scan'],
    cta: 'Start free career test', featured: false,
  },
  {
    id: 'report', name: 'Full Career Report', price: '$9.99', promise: 'Tax included · one-time purchase',
    desc: 'Add the complete fit explanation and exploration roadmap.',
    features: ['Everything in Free', 'Full HTML/PDF report', '30-day private Career Growth plan', '5 Career Coach questions per assessment', 'Job Feed access'],
    cta: 'Get the full report', featured: true,
  },
  {
    id: 'resume', name: 'Resume Direction Pack', price: '$19.99', promise: 'Tax included · one-time purchase',
    desc: 'Add evidence-led resume diagnostics and traceable role tailoring.',
    features: ['Everything in Full Career Report', '30-day or 90-day private Career Growth plan', '1 role / JD slot', '3 tailoring uses total', '3 re-scans total', '5 exports total'],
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
            <Link className={plan.featured ? 'btn btn-primary' : 'btn btn-secondary'} href={destination(plan.id)}>{plan.cta}</Link>
          </article>
        ))}
      </section>
      <div className="public-v5-addon-note">
        <strong>Upgrade later for $10</strong>
        <span>Already bought the $9.99 Full Career Report? Within 30 days, upgrade the same assessment to the Resume Direction Pack for $10—your total stays $19.99. Adds 1 role/JD slot, 3 tailoring uses, 3 re-scans, and 5 exports; no extra report or Career Coach quota.</span>
      </div>
      <p className="public-v5-purchase-note">One-time digital purchases. No subscription or automatic renewal. Displayed paid prices include applicable tax. Payments are not currently live.</p>
    </div>
  );
}
