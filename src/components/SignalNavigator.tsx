'use client';

import Link from 'next/link';
import { useState } from 'react';

const careerPathStages = [
  {
    step: '01',
    label: 'Discover strengths',
    eyebrow: 'Free assessment',
    title: 'Understand your starting point',
    description: 'Explore your interests, work style, values, and AI-era skills without committing to a fixed label.',
    outcome: 'A clearer picture of what fits you',
  },
  {
    step: '02',
    label: 'Choose a direction',
    eyebrow: 'Career matches',
    title: 'Compare directions worth exploring',
    description: 'Use explainable career matches to choose one realistic direction for deeper research.',
    outcome: 'One direction to test in the real world',
  },
  {
    step: '03',
    label: 'Build a 30/90-day plan',
    eyebrow: 'Career Growth',
    title: 'Turn one direction into weekly actions',
    description: 'Organize learning, portfolio, networking, and interview steps into a private plan lasting 30 or 90 days.',
    outcome: 'A practical plan you can start this week',
  },
  {
    step: '04',
    label: 'Take weekly action',
    eyebrow: 'Private check-ins',
    title: 'Keep progress visible and manageable',
    description: 'Complete focused actions, record milestones, and see what to do next without exposing private notes.',
    outcome: 'Steady progress instead of a vague goal',
  },
  {
    step: '05',
    label: 'Review and adjust',
    eyebrow: 'Weekly review',
    title: 'Learn from progress and refine the path',
    description: 'Review what worked, choose the next action, and share only approved progress fields when you decide to.',
    outcome: 'A path that adapts as you learn',
  },
] as const;

export function SignalNavigator() {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeStage = careerPathStages[activeIndex];

  return (
    <div className="signal-navigator career-path-preview panel" data-signal-navigator>
      <div className="career-path-heading">
        <div>
          <span className="career-path-kicker">Your career path</span>
          <h2>From strengths to action</h2>
        </div>
        <span className="career-path-example">Example journey</span>
      </div>

      <div className="career-path-track" role="group" aria-label="Career planning stages">
        <span
          className="career-path-progress"
          style={{
            '--career-path-progress-desktop': `${activeIndex * 20}%`,
            '--career-path-progress-mobile': `${activeIndex * 55}px`,
          } as React.CSSProperties}
          aria-hidden="true"
        />
        {careerPathStages.map((stage, index) => (
          <button
            type="button"
            className={`career-path-node${index === activeIndex ? ' is-active' : ''}${index < activeIndex ? ' is-complete' : ''}`}
            data-career-path-step
            key={stage.step}
            aria-pressed={index === activeIndex}
            aria-controls="career-path-stage-details"
            onClick={() => setActiveIndex(index)}
          >
            <span className="career-path-number">{stage.step}</span>
            <span>{stage.label}</span>
          </button>
        ))}
      </div>

      <div
        className="career-path-detail"
        id="career-path-stage-details"
        role="region"
        aria-label="Career path stage details"
        aria-live="polite"
      >
        <div className="career-path-detail-copy">
          <span className="career-path-detail-kicker">Step {activeStage.step} · {activeStage.eyebrow}</span>
          <h3>{activeStage.title}</h3>
          <p>{activeStage.description}</p>
        </div>
        <div className="career-path-outcome">
          <span>Outcome</span>
          <strong>{activeStage.outcome}</strong>
        </div>
      </div>

      <div className="career-path-actions">
        <Link className="btn btn-primary" href="/test">Start free assessment</Link>
        <Link className="career-path-text-link" href="/growth">Explore Career Growth <span aria-hidden="true">→</span></Link>
      </div>
    </div>
  );
}
