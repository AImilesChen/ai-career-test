'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';

const plans = [
  {
    id: 'free',
    name: 'Free',
    price: '$0.00',
    promise: 'No payment required',
    desc: 'Complete the 40-question test and see your top career signals and matches.',
    features: ['40-question career test', 'Top signal summary', 'Starter career matches'],
  },
  {
    id: 'report',
    name: 'Full Career Report',
    price: '$9.99',
    promise: 'Tax included · one-time purchase',
    desc: 'Full fit explanations, watch-outs, and a 30-day exploration roadmap.',
    features: ['Your full signal profile', 'Expanded career matches', '30-day exploration roadmap'],
  },
  {
    id: 'resume',
    name: 'Resume Direction Pack',
    price: '$19.99',
    promise: 'Tax included · one-time purchase',
    desc: 'Everything in the full report, plus evidence-led resume diagnostics and traceable role tailoring.',
    features: [
      'Everything in Full Career Report',
      '1 role / JD slot and 3 tailoring uses total',
      '3 re-scans and 5 exports total',
      'Source-provenance review before acceptance',
      'PDF and DOCX deterministic templates',
    ],
  },
] as const;

type PlanId = (typeof plans)[number]['id'];

export function PricingCards({ assessmentId }: { assessmentId?: string }) {
  const [selected, setSelected] = useState<PlanId>('report');
  const router = useRouter();

  const continueWithSelection = () => {
    if (selected === 'free') {
      router.push('/test');
      return;
    }
    router.push(
      assessmentId
        ? `/checkout?plan=${selected}&assessment_id=${encodeURIComponent(assessmentId)}`
        : `/test?plan=${selected}`,
    );
  };

  return (
    <div>
      <div className="pricing-grid" role="radiogroup" aria-label="Report options">
        {plans.map((plan) => (
          <label
            className={`price-card panel ${selected === plan.id ? 'selected-card' : ''}`}
            key={plan.id}
          >
            {plan.id === 'report' && <span className="price-badge">Most popular</span>}
            <input
              type="radio"
              name="plan"
              value={plan.id}
              checked={selected === plan.id}
              onChange={() => setSelected(plan.id)}
            />
            <span className="choice-dot" />
            <span className="price-card-copy">
              <strong className="price-title">{plan.name}</strong>
              <strong className="price">{plan.price}</strong>
              <span className="muted">{plan.promise}</span>
              <span>{plan.desc}</span>
              <ul>
                {plan.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </span>
          </label>
        ))}
      </div>
      <div className="price-action-bar">
        <button className="btn btn-primary price-cta" onClick={continueWithSelection}>
          {selected === 'free' ? 'Start free career test' : 'Continue with selected option'}
        </button>
        <p className="muted center">No subscription. No automatic renewal.</p>
      </div>
    </div>
  );
}
