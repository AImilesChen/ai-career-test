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

export function ResultView({ id }: { id: string }) {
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
          <div className="test-actions"><button className="btn btn-secondary" onClick={() => window.location.reload()}>Try again</button><Link className="btn btn-primary" href="/test">Take the test</Link></div>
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
      <section className="section"><div className="shell"><p className="eyebrow">Keep building</p><h2>Use your result across the Career Toolkit</h2><div className="grid3">
        <article className="panel result-card"><h3>Explore career paths</h3><p className="muted">Compare reviewed guides for daily work, preparation routes, and transferable skills.</p><Link className="text-link" href="/careers">Explore Careers →</Link></article>
        <article className="panel result-card"><h3>Prepare for interviews</h3><p className="muted">Build specific, evidence-based answers with reviewed public guides.</p><Link className="text-link" href="/interview-prep">Open Interview Prep →</Link></article>
        <article className="panel result-card"><h3>Choose a resume layout</h3><p className="muted">Preview Modern, Classic, and Minimal before creating private application materials.</p><Link className="text-link" href="/resume-templates">View Resume Templates →</Link></article>
        <article className="panel result-card"><h3>Build your resume</h3><p className="muted">Create and version a private resume from scratch.</p><Link className="text-link" href="/workspace/resumes/new">Start Resume Builder →</Link></article>
        <article className="panel result-card"><h3>Open your workspace</h3><p className="muted">Find cover letters, interview practice, mock interviews, and negotiation planning in one place.</p><Link className="text-link" href="/workspace?tab=tools#career-toolkit">Open Career Toolkit →</Link></article>
      </div></div></section>
      <section className="section"><div className="shell prose panel result-state"><p className="eyebrow">Career Growth</p><h2>Turn this direction into a practical plan</h2><p className="muted">Preview a 30-day or 90-day private action plan with check-ins, weekly reviews, milestones, and progress sharing you control.</p><div className="test-actions"><Link className="btn btn-primary" href="/growth">See Career Growth</Link><Link className="btn btn-secondary" href={`/pricing?assessment_id=${encodeURIComponent(data.id)}`}>View access options</Link></div></div></section>
      <PaidReportPanel assessmentId={data.id} />
    </main>
  );
}
