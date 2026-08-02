'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError, type AssessmentResult } from '@/lib/api';
import { PaidReportPanel } from '@/components/PaidReportPanel';
import { AccessBadges } from '@/components/AccessBadges';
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
      <section className="section result-summary-section"><div className="shell"><p className="eyebrow">Your Signal Navigator summary</p><h1>{label[data.strongest]}</h1><p className="muted result-intro">Your strongest signal is {data.strongest}. Treat this as a direction to explore, not a fixed label.</p><div className="score-grid">{Object.entries(data.totals).map(([key, value]) => <div className="panel score" key={key}><strong>{key}</strong><span>{Math.round(value)}%</span></div>)}</div></div></section>
      <div id="full-report" data-testid="full-report" className="full-report-anchor"><PaidReportPanel assessmentId={data.id} autoStart /></div>
      <section className="section"><div className="shell"><h2>Top career directions to explore</h2><div className="grid3">{careerMatches.map((match, index) => <article className="panel result-card" key={match.title}><span className="eyebrow">Match {index + 1}</span><h3>{match.title}</h3>{match.matchScore > 0 && <strong>{match.matchScore}% fit</strong>}<p className="muted">Review real job descriptions, speak with someone in the field, and try a small project before making a major decision.</p></article>)}</div></div></section>
      <section className="section"><div className="shell prose panel result-state"><h2>Next step</h2><p className="muted">Explore one match this week and note what feels energizing, realistic, and worth learning.</p><Link className="btn btn-primary" href={`/pricing?assessment_id=${encodeURIComponent(data.id)}`}>View report options</Link></div></section>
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
