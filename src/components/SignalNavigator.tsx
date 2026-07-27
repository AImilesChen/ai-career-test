'use client';

import Link from 'next/link';
import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';

const stages = [
  {
    label: 'Discover strengths',
    shortLabel: 'Strengths',
    kicker: 'Step 01 · Assessment',
    title: 'See your strongest signals',
    description: 'Start with a structured look at interests, traits, values, and skills.',
    outcome: 'A clearer view of what fits you',
    x: '50%',
    y: '7%',
    angle: '0deg',
  },
  {
    label: 'Choose a direction',
    shortLabel: 'Direction',
    kicker: 'Step 02 · Direction',
    title: 'Compare realistic directions',
    description: 'Use the assessment as evidence, then choose the direction that deserves deeper exploration.',
    outcome: 'One direction worth testing',
    x: '88%',
    y: '36%',
    angle: '72deg',
  },
  {
    label: 'Build a 30/90-day plan',
    shortLabel: 'Plan',
    kicker: 'Step 03 · Plan',
    title: 'Turn one direction into weekly actions',
    description: 'Choose a 30 or 90-day horizon and break it into practical milestones you can activate when ready.',
    outcome: 'A focused plan for 30 or 90 days',
    x: '73%',
    y: '82%',
    angle: '144deg',
  },
  {
    label: 'Track real progress',
    shortLabel: 'Action',
    kicker: 'Step 04 · Action',
    title: 'Build evidence through action',
    description: 'Check in on completed work, skipped steps, milestones, and the evidence you are creating.',
    outcome: 'Visible progress, not vague intent',
    x: '27%',
    y: '82%',
    angle: '216deg',
  },
  {
    label: 'Review and adjust',
    shortLabel: 'Review',
    kicker: 'Step 05 · Weekly review',
    title: 'Review, learn, and adjust',
    description: 'Use a short weekly review to notice what changed and choose the next useful action.',
    outcome: 'A plan that can adapt with you',
    x: '12%',
    y: '36%',
    angle: '288deg',
  },
] as const;

function StageIcon({ index }: { index: number }) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.8,
  };

  if (index === 0) {
    return <svg viewBox="0 0 24 24" aria-hidden="true" data-career-stage-icon><path {...common} d="M12 3l1.3 4.2L17.5 9l-4.2 1.5L12 15l-1.4-4.5L6.5 9l4.1-1.8L12 3Z"/><path {...common} d="M18.5 14.5l.7 2.2 2.3.8-2.3.8-.7 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z"/></svg>;
  }
  if (index === 1) {
    return <svg viewBox="0 0 24 24" aria-hidden="true" data-career-stage-icon><circle {...common} cx="12" cy="12" r="8.5"/><path {...common} d="M15.8 8.2l-2.1 5.5-5.5 2.1 2.1-5.5 5.5-2.1Z"/></svg>;
  }
  if (index === 2) {
    return <svg viewBox="0 0 24 24" aria-hidden="true" data-career-stage-icon><rect {...common} x="4" y="5.5" width="16" height="14" rx="2"/><path {...common} d="M8 3.5v4M16 3.5v4M4 10h16M8 14h3M14 14h2"/></svg>;
  }
  if (index === 3) {
    return <svg viewBox="0 0 24 24" aria-hidden="true" data-career-stage-icon><circle {...common} cx="12" cy="12" r="8.5"/><path {...common} d="m8.2 12.2 2.4 2.4 5.4-5.3"/></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true" data-career-stage-icon><path {...common} d="M18.5 8A7.5 7.5 0 1 0 19 15M18.5 4v4h-4M5.5 20v-4h4"/></svg>;
}

export function SignalNavigator() {
  const [selectedStage, setSelectedStage] = useState(0);
  const nodeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const stage = stages[selectedStage];

  function selectAndFocus(nextIndex: number) {
    setSelectedStage(nextIndex);
    nodeRefs.current[nextIndex]?.focus();
  }

  function handleNodeKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % stages.length;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + stages.length) % stages.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = stages.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    selectAndFocus(nextIndex);
  }

  return (
    <div className="signal-navigator career-orbit-preview panel" data-signal-navigator>
      <div className="career-orbit-heading">
        <div>
          <span className="career-orbit-kicker">Career path preview</span>
          <h2>From strengths to action</h2>
        </div>
        <span className="career-orbit-example">Example journey</span>
      </div>

      <div className="career-orbit-layout">
        <div
          className="career-orbit-map"
          role="group"
          aria-label="Career planning stages"
          style={{ '--orbit-stage-angle': stage.angle } as CSSProperties}
        >
          <div className="career-orbit-ambient" aria-hidden="true" />
          <div className="career-orbit-sweep" data-radar-sweep aria-hidden="true" />
          {[1, 2, 3].map((ring) => (
            <span key={ring} className={`career-orbit-ring career-orbit-ring-${ring}`} data-career-orbit-ring aria-hidden="true" />
          ))}
          <span
            className="career-orbit-glider"
            data-orbit-glider
            data-active-stage={selectedStage + 1}
            aria-hidden="true"
          />
          <div className="career-orbit-core" aria-hidden="true">
            <span>Career fit</span>
            <strong>{String(selectedStage + 1).padStart(2, '0')}</strong>
            <small>{stage.shortLabel}</small>
          </div>

          {stages.map((item, index) => (
            <button
              key={item.label}
              ref={(node) => { nodeRefs.current[index] = node; }}
              type="button"
              className={`career-orbit-node${index === selectedStage ? ' is-active' : ''}${index < selectedStage ? ' is-complete' : ''}`}
              style={{ '--orbit-node-x': item.x, '--orbit-node-y': item.y } as CSSProperties}
              data-career-path-step
              data-career-orbit-node
              aria-label={item.label}
              aria-controls="career-path-stage-details"
              aria-pressed={index === selectedStage}
              tabIndex={index === selectedStage ? 0 : -1}
              onClick={() => setSelectedStage(index)}
              onKeyDown={(event) => handleNodeKeyDown(index, event)}
            >
              <span className="career-orbit-node-icon" aria-hidden="true"><StageIcon index={index} /></span>
              <span className="career-orbit-node-label" aria-hidden="true">{item.shortLabel}</span>
            </button>
          ))}
        </div>

        <div
          className="career-orbit-detail"
          id="career-path-stage-details"
          role="region"
          aria-label="Career path stage details"
          aria-live="polite"
        >
          <span className="career-orbit-detail-kicker">{stage.kicker}</span>
          <h3>{stage.title}</h3>
          <p>{stage.description}</p>
          <div className="career-orbit-outcome">
            <span>What this adds</span>
            <strong>{stage.outcome}</strong>
          </div>
        </div>
      </div>

      <div className="career-orbit-actions">
        <Link className="btn btn-primary" href="/test">Start free assessment</Link>
        <Link className="career-orbit-text-link" href="/growth">Explore Career Growth <span aria-hidden="true">→</span></Link>
      </div>
    </div>
  );
}
