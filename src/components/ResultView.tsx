'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError, type AssessmentResult } from '@/lib/api';
import type { PaidOption } from '@/lib/continuation';
import { PlanChoice } from './TaskFlow';
import { PaidReportPanel } from '@/components/PaidReportPanel';
import { AccessBadges } from '@/components/AccessBadges';
import type { Dimension } from '@/lib/questions';

const dimensionName: Record<Dimension, string> = {
  interests: 'Interests',
  personality: 'Personality',
  values: 'Values',
  skills: 'Skills',
};

const signalExplanation: Record<Dimension, string> = {
  interests: 'You are most engaged when exploring ideas, possibilities, and the kinds of work that hold your attention.',
  personality: 'Your clearest pattern is the way you prefer to work, adapt, and contribute with other people.',
  values: 'Your clearest pattern is the purpose, conditions, and priorities you want your work to support.',
  skills: 'Your clearest pattern is the practical capability you can apply and continue developing through experience.',
};

const scoreExplanation: Record<Dimension, string> = {
  interests: 'Interest and motivation signal',
  personality: 'Preferred work-style signal',
  values: 'Purpose and priorities signal',
  skills: 'Current capability signal',
};

type MatchFit = Partial<Record<'interestFit' | 'personalityFit' | 'valuesFit' | 'skillsFit', number>>;

function strongestMatchFit(match: MatchFit): Dimension | null {
  const fits: Array<[Dimension, number | undefined]> = [
    ['interests', match.interestFit],
    ['personality', match.personalityFit],
    ['values', match.valuesFit],
    ['skills', match.skillsFit],
  ];
  const available = fits.filter((entry): entry is [Dimension, number] => typeof entry[1] === 'number');
  return available.sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function matchReason(match: MatchFit): string {
  const fit = strongestMatchFit(match);
  if (!fit) return 'This direction reflects the combined pattern across your interests, work style, values, and skills.';
  return `Strong alignment with the ${fit} behind this match. Use it as a direction to validate through real role research.`;
}

export function ResultView({ id, plan }: { id: string; plan?: PaidOption }) {
  const [data, setData] = useState<AssessmentResult | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'expired'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    setState('loading');
    api
      .getAssessment(id)
      .then((result) => {
        if (active) {
          setData(result);
          setState('ready');
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        const expired = error instanceof ApiError && (error.status === 410 || error.code === 'assessment_expired');
        setState(expired ? 'expired' : 'failed');
        setMessage(error instanceof Error ? error.message : 'The result could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (state === 'loading') return <main id="main" className="section"><div className="shell prose"><h1>Loading your secure result…</h1><p className="muted">This can take a moment.</p></div></main>;
  if (!data || state !== 'ready') {
    return (
      <main id="main" className="section">
        <div className="shell prose panel result-state">
          <h1>{state === 'expired' ? 'This result link has expired' : 'Your result is unavailable'}</h1>
          <p className="muted">{message || 'Check your connection and try again.'}</p>
          <div className="test-actions"><button className="btn btn-secondary" onClick={() => window.location.reload()}>Try again</button><Link className="text-link" href="/workspace?tab=reports">Find my results</Link><Link className="btn btn-primary" href="/test">Take the test</Link></div>
        </div>
      </main>
    );
  }

  const limited = data.scoring?.responseQuality === 'limited';
  const careerMatches = data.scoring?.careerMatches ?? data.matches.map((title) => ({ title, matchScore: 0 }));

  return (
    <main id="main">
      <section className="section result-summary-section">
        <div className="shell free-result-summary">
          <p className="eyebrow">Free result · Test completed</p>
          <h1>Your free career results are ready</h1>
          <p className="muted result-intro">Based on your interests, personality, values, and skills, here is your starting direction.</p>
          {plan && <PlanChoice key={id} plan={plan} id={id}/>}
          <div className="primary-signal panel">
            <span className="eyebrow">Your Signal Navigator summary</span>
            <h2>{limited ? 'Explore a few different types of work' : 'Your strongest career signal: ' + dimensionName[data.strongest]}</h2>
            <p>{limited ? 'Your answers do not show a clear interest preference. The five examples below are unranked.' : signalExplanation[data.strongest]}</p>
            <p className="muted">{limited ? 'Compare the daily tasks and note which ones you would like to try.' : 'Start by exploring roles that reward this signal. Treat it as a direction to investigate, not a fixed career label.'}</p>
          </div>
          <div className="score-grid" aria-label="Your four career signals">
            {(Object.entries(data.totals) as Array<[Dimension, number]>).map(([key, value]) => (
              <div className={`panel score${!limited && key === data.strongest ? ' score-strongest' : ''}`} key={key}>
                <strong>{dimensionName[key]}</strong>
                <span>{Math.round(value)}%</span>
                <small>{!limited && key === data.strongest ? 'Your clearest signal' : scoreExplanation[key]}</small>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="section free-career-section" data-testid="free-career-matches">
        <div className="shell">
          <p className="eyebrow">Your free career snapshot</p>
          <h2>{limited ? 'Career examples to explore' : 'Top career directions to explore'}</h2>
          <p className="muted free-career-intro">Use these matches as a shortlist for research and small experiments—not as guaranteed outcomes.</p>
          <div className="grid3 free-career-grid">
            {careerMatches.map((match, index) => (
              <article className="panel result-card" key={match.title}>
                <span className="eyebrow">{limited ? 'Example' : 'Match'} {index + 1}</span>
                <h3>{match.title}</h3>
                {!limited && typeof match.matchScore === 'number' && match.matchScore > 0 && <strong>{match.matchScore}{data.scoring?.catalogVersion ? '/100 fit' : '% fit'}</strong>}
                <p className="muted">{'reason' in match && match.reason ? match.reason : matchReason(match)}</p>
              </article>
            ))}
          </div>
          <aside className="free-result-boundary" aria-label="Free result scope">
            <div>
              <strong>This is your free career snapshot.</strong>
              <p>{limited ? 'Consider exploring one example or retaking the test after you try a new activity.' : 'It shows your strongest signal and initial career directions. Explore one match this week and note what feels energizing, realistic, and worth learning.'}</p>
            </div>
            <p>The optional complete report explains your fit reasoning, strengths, development areas, and next steps in greater depth.</p>
            {data.scoring?.catalogVersion && <p>Adapted from O*NET® 31.1. <Link href="/methodology#data-sources">Data credits and scoring</Link></p>}
          </aside>
        </div>
      </section>
      <div id="full-report" data-testid="full-report" className="full-report-anchor"><PaidReportPanel assessmentId={data.id} autoStart /></div>
      <section className="section result-path-section" data-testid="career-path"><div className="shell">
        <p className="eyebrow">Your next steps</p>
        <h2>From your report to interview readiness</h2>
        <p className="muted result-path-intro">Follow the path in order, or use only the step you need. Access is shown before you open each tool.</p>
        <ol className="result-path" aria-label="Report to interview path">
          <li className="panel result-path-card">
            <span className="result-path-number" aria-hidden="true">01</span><AccessBadges free />
            <h3>Report</h3>
            <p>Keep your free starter result, or choose the optional $9.99 Full Career Report for deeper fit rationale and next steps.</p>
            <div className="result-path-links"><Link className="text-link" href={`/pricing?assessment_id=${encodeURIComponent(data.id)}`}>View report options</Link><Link className="text-link" href="/careers">Explore career paths</Link></div>
          </li>
          <li className="panel result-path-card">
            <span className="result-path-number" aria-hidden="true">02</span><AccessBadges signIn plan="eligible plan" />
            <h3>Plan</h3>
            <h4>Turn this direction into a practical plan</h4>
            <p>Use a private 30-day or 90-day action plan: the Full Career Report includes 30 days, while the Resume Direction Pack includes 90 days.</p>
            <Link className="text-link" href="/growth">Open Career Growth</Link>
          </li>
          <li className="panel result-path-card">
            <span className="result-path-number" aria-hidden="true">03</span><AccessBadges signIn plan="Resume Direction Pack" />
            <h3>Resume</h3>
            <p>Choose a free template, then create, save, and export a private evidence-based resume with pack access.</p>
            <div className="result-path-links"><Link className="text-link" href="/resume-templates">Preview resume templates</Link><Link className="text-link" href="/workspace/resumes/new">Build my resume</Link></div>
          </li>
          <li className="panel result-path-card">
            <span className="result-path-number" aria-hidden="true">04</span><AccessBadges free signIn plan="Resume Direction Pack" />
            <h3>Interview</h3>
            <p>Read reviewed preparation guides free. Sign in with pack access when you are ready for private practice and text mock interviews.</p>
            <Link className="text-link" href="/interview-prep">Prepare for interviews</Link>
          </li>
        </ol>
        <p className="result-path-all-tools"><Link className="text-link" href="/workspace?tab=tools#career-toolkit">Open all Career Toolkit tools</Link></p>
      </div></section>
    </main>
  );
}
