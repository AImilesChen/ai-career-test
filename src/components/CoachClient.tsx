'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

type CoachContext = {
  topCareer: string | null;
  otherMatches: string[];
  strongestSignal: string | null;
};

type State = {
  access: 'active' | 'locked';
  quota: { used: number; reserved: number; limit: number };
  context?: CoachContext;
  questions: Array<{ id: string; status: string; answer?: string; intent_code: string }>;
};

const strengthLabels: Record<string, string> = {
  interests: 'the work that naturally holds your interest',
  personality: 'the way you prefer to work',
  values: 'what matters most to you at work',
  skills: 'your current skill confidence',
};

function questionStarters(topCareer: string) {
  return [
    `Which skills should I learn first for ${topCareer}?`,
    `Create a 30-day action plan to start moving toward ${topCareer}.`,
    `How can I compare ${topCareer} with my other career options?`,
    `How should I prepare for a ${topCareer} interview?`,
    `How can I use my transferable strengths to make a career transition into ${topCareer}?`,
  ];
}

export function CoachClient({ assessmentId }: { assessmentId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [question, setQuestion] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try {
      const response = await fetch(`/v1/coach?assessmentId=${encodeURIComponent(assessmentId)}`);
      if (!response.ok) throw new Error(response.status === 401 ? 'Sign in to use Career Coach.' : 'Coach access could not be verified.');
      setState(await response.json());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Coach is unavailable.');
    }
  }, [assessmentId]);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/v1/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ assessmentId, question }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Question could not be submitted.');
      setQuestion('');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Question could not be submitted.');
    } finally {
      setBusy(false);
    }
  }

  if (!state && !error) {
    return <main id="main" className="coach-main"><div className="shell coach-shell"><p className="muted" role="status">Loading your career context…</p></div></main>;
  }
  if (!state && error) {
    return (
      <main id="main" className="coach-main">
        <div className="shell coach-shell">
          <section className="coach-locked panel">
            <div className="resume-alert resume-alert-error" role="alert">{error}</div>
            <button className="btn btn-primary" type="button" onClick={() => void load()}>Retry loading Career Coach</button>
          </section>
        </div>
      </main>
    );
  }

  const context = state?.context;
  const topCareer = context?.topCareer || 'your top career direction';
  const starters = questionStarters(topCareer);
  const remaining = state ? Math.max(0, state.quota.limit - state.quota.used - state.quota.reserved) : 0;
  const exhausted = remaining <= 0;

  return (
    <main id="main" className="coach-main">
      <div className="shell coach-shell">
        <header className="coach-hero">
          <div>
            <p className="eyebrow">Your private career workspace</p>
            <h1>Career Coach</h1>
            <p className="coach-lead">Turn your assessment into a focused career decision and a practical next move.</p>
          </div>
          {state?.access === 'active' && (
            <div className="coach-quota" aria-live="polite">
              <strong>{remaining} questions remaining</strong>
              <span>Each submitted question uses one of the five included with your report.</span>
            </div>
          )}
        </header>

        {error && <div className="resume-alert resume-alert-error" role="alert">{error}</div>}
        {state?.access === 'locked' && (
          <section className="coach-locked panel">
            <h2>Career Coach is included with the Full Career Report</h2>
            <p>Open an entitled assessment from My Reports to continue.</p>
            <Link className="btn btn-primary" href="/workspace?tab=reports">Open My Reports</Link>
          </section>
        )}

        {state?.access === 'active' && (
          <>
            <section className="coach-context-card" aria-labelledby="coach-context-title">
              <div>
                <p className="eyebrow">Based on this assessment</p>
                <h2 id="coach-context-title">Your current career context</h2>
              </div>
              <div className="coach-context-primary">
                <span>Top direction</span>
                <strong>{context?.topCareer || 'Career direction available in your report'}</strong>
              </div>
              {Boolean(context?.otherMatches.length) && (
                <p><strong>Also worth comparing:</strong> {context?.otherMatches.join(' · ')}</p>
              )}
              {context?.strongestSignal && (
                <p><strong>Strongest signal:</strong> {strengthLabels[context.strongestSignal] || context.strongestSignal}</p>
              )}
            </section>

            <div className="coach-start-grid">
              <section className="coach-guidance panel" aria-labelledby="coach-guidance-title">
                <p className="eyebrow">Start with a goal</p>
                <h2 id="coach-guidance-title">What would you like help with today?</h2>
                <p>Choose a question to edit, or write your own below.</p>
                <div className="coach-starters" aria-label="Recommended career questions">
                  {starters.map((starter) => (
                    <button key={starter} type="button" onClick={() => setQuestion(starter)}>{starter}<span aria-hidden="true">→</span></button>
                  ))}
                </div>
              </section>

              <aside className="coach-output-preview" aria-labelledby="coach-output-title">
                <p className="eyebrow">Before you ask</p>
                <h2 id="coach-output-title">What you will get</h2>
                <ol>
                  <li><span>1</span><div><strong>A focused response</strong><p>Guidance matched to the kind of help you choose.</p></div></li>
                  <li><span>2</span><div><strong>Assessment-informed context</strong><p>Relevant signals from this assessment, without exposing your raw answers.</p></div></li>
                  <li><span>3</span><div><strong>Three practical next steps</strong><p>Small actions you can take without changing everything at once.</p></div></li>
                </ol>
                <p className="coach-disclaimer">AI-assisted guidance for career exploration—not a promise of employment or professional counseling.</p>
              </aside>
            </div>

            <section className="coach-composer panel" aria-labelledby="coach-compose-title">
              <div className="coach-composer-heading">
                <div><p className="eyebrow">Ask in your own words</p><h2 id="coach-compose-title">Your career question</h2></div>
                <span>{question.length}/2000</span>
              </div>
              <form onSubmit={submit}>
                <label className="sr-only" htmlFor="coach-question">Your career question</label>
                <textarea
                  id="coach-question"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  rows={5}
                  maxLength={2000}
                  required
                  disabled={busy || exhausted}
                  placeholder={`Example: Which skills should I build first for ${topCareer}?`}
                />
                <div className="coach-composer-actions">
                  <details>
                    <summary>Your question stays private</summary>
                    <p>Your exact words stay on our system. The AI receives only a safe question category and limited assessment signals—not your raw question, identity, answers, résumé, or files.</p>
                  </details>
                  <button className="btn btn-primary" disabled={busy || exhausted || !question.trim()}>
                    {busy ? 'Preparing guidance…' : exhausted ? 'All five questions used' : 'Get my guidance'}
                  </button>
                </div>
              </form>
            </section>

            <section className="coach-history" aria-label="Coach answers">
              <div className="coach-history-heading"><p className="eyebrow">Your workspace</p><h2>Your previous guidance</h2></div>
              {!state.questions.length && <div className="coach-empty"><strong>No guidance yet</strong><p>Choose a recommended question above to get started.</p></div>}
              <div className="coach-answer-list">
                {state.questions.map((item) => (
                  <article className="panel" key={item.id}>
                    <span className="status-chip">{item.intent_code.replaceAll('_', ' ')}</span>
                    <p>{item.answer || (item.status === 'processing' ? 'Preparing your guidance…' : 'This question could not be completed.')}</p>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
