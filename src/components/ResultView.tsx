'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError, type AssessmentResult } from '@/lib/api';
import { PaidReportPanel } from '@/components/PaidReportPanel';
import type { Dimension } from '@/lib/questions';

const label: Record<Dimension, string> = {
  interests: 'Exploratory interests',
  personality: 'Adaptive work style',
  values: 'Purpose-led values',
  skills: 'AI-ready skills',
};

export function ResultView({ id, checkoutSessionId }: { id: string; checkoutSessionId?: string }) {
  const [data, setData] = useState<AssessmentResult | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'missing' | 'expired'>('loading');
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
        const missing = error instanceof ApiError && error.status === 404;
        setState(expired ? 'expired' : missing ? 'missing' : 'failed');
        setMessage(
          expired
            ? 'Results are retained for a limited period. Take the assessment again for a current result.'
            : missing
              ? 'The assessment may have been removed, or the link may be incomplete.'
              : 'We could not load this result. Check your connection and try again.',
        );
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
          <h1>{state === 'expired' ? 'This result link has expired' : state === 'missing' ? 'This result link is not valid' : 'Your result is temporarily unavailable'}</h1>
          <p className="muted">{message}</p>
          <div className="test-actions">
            {state === 'failed' && <button className="btn btn-secondary" onClick={() => window.location.reload()}>Try again</button>}
            <Link className="btn btn-primary" href="/test">Take the test</Link>
            <Link className="btn btn-secondary" href="/support">Contact support</Link>
          </div>
        </div>
      </main>
    );
  }

  const careerMatches = data.scoring?.careerMatches ?? data.matches.map((title) => ({ title, matchScore: 0 }));

  return (
    <main id="main">
      <section className="section"><div className="shell"><p className="eyebrow">Your Signal Navigator summary</p><h1>{label[data.strongest]}</h1><p className="muted result-intro">Your strongest signal is {data.strongest}. Treat this as a direction to explore, not a fixed label.</p><div className="score-grid">{Object.entries(data.totals).map(([key, value]) => <div className="panel score" key={key}><strong>{key}</strong><span>{Math.round(value)}%</span></div>)}</div></div></section>
      <section className="section"><div className="shell"><h2>Top career directions to explore</h2><div className="grid3">{careerMatches.map((match, index) => <article className="panel result-card" key={match.title}><span className="eyebrow">Match {index + 1}</span><h3>{match.title}</h3>{match.matchScore > 0 && <strong>{match.matchScore}% fit</strong>}<p className="muted">Review real job descriptions, speak with someone in the field, and try a small project before making a major decision.</p></article>)}</div></div></section>
      <section className="section"><div className="shell prose panel result-state"><h2>Next step</h2><p className="muted">Explore one match this week and note what feels energizing, realistic, and worth learning.</p><Link className="btn btn-primary" href={`/pricing?assessment_id=${encodeURIComponent(data.id)}`}>View report options</Link></div></section>
      <PaidReportPanel assessmentId={data.id} checkoutSessionId={checkoutSessionId} />
    </main>
  );
}
