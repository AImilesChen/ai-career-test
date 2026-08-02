'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { buildCoachValuePlan } from '@/lib/coach-value-plan';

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
  const [planBusy, setPlanBusy] = useState(false);
  const [planResult, setPlanResult] = useState<{ id?: string; message?: string; error?: string }>({});
  const planIdempotencyKey = useRef<string>('');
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

  async function addToPlan(targetCareerId: string) {
    setPlanBusy(true);
    setPlanResult({});
    try {
      if (!planIdempotencyKey.current) planIdempotencyKey.current = crypto.randomUUID();
      const response = await fetch('/v1/growth/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': planIdempotencyKey.current },
        body: JSON.stringify({
          targetCareerId,
          durationDays: 30,
          cadence: 'balanced',
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          source: 'coach',
          assessmentId,
        }),
      });
      const body = await response.json() as { plan?: { id?: string }; error?: { code?: string; message?: string } };
      if (!response.ok || !body.plan?.id) {
        if (body.error?.code === 'ACTIVE_PLAN_EXISTS') {
          setPlanResult({ error: 'You already have an active plan. Open Career Growth to review it before adding another.' });
          return;
        }
        throw new Error(body.error?.message || 'This advice could not be added to a plan.');
      }
      setPlanResult({ id: body.plan.id, message: 'Added to your private 30-day plan.' });
    } catch (cause) {
      setPlanResult({ error: cause instanceof Error ? cause.message : 'This advice could not be added to a plan.' });
    } finally {
      setPlanBusy(false);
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
  const valuePlan = buildCoachValuePlan(topCareer);
  const starters = questionStarters(topCareer);
  const remaining = state ? Math.max(0, state.quota.limit - state.quota.used - state.quota.reserved) : 0;
  const exhausted = remaining <= 0;
  const hasAnsweredGuidance = Boolean(state?.questions.some((item) => item.status === 'answered' && item.answer));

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

            {hasAnsweredGuidance && (
              <section className="coach-value-plan" aria-labelledby="coach-value-plan-title">
                <div className="coach-value-heading">
                  <div>
                    <p className="eyebrow">Career-specific route</p>
                    <h2 id="coach-value-plan-title">{valuePlan.careerLabel} skill route</h2>
                    <p>Use this as a focused sequence—not a checklist you must finish all at once.</p>
                  </div>
                  <div className="coach-plan-action">
                    <button className="btn btn-primary" type="button" disabled={planBusy || Boolean(planResult.id)} onClick={() => void addToPlan(valuePlan.targetCareerId)}>
                      {planBusy ? 'Adding to your plan…' : planResult.id ? 'Added to 30-day plan' : 'Add this advice to my 30-day plan'}
                    </button>
                    <span>This creates a private draft you can review before activating.</span>
                  </div>
                </div>

                {planResult.message && planResult.id && (
                  <div className="coach-plan-success" role="status"><strong>{planResult.message}</strong><Link href={`/growth/plans/${planResult.id}`}>Open my 30-day plan</Link></div>
                )}
                {planResult.error && (
                  <div className="resume-alert resume-alert-error" role="alert">{planResult.error} <Link href="/growth">Open Career Growth</Link></div>
                )}

                <div className="coach-skill-grid">
                  {valuePlan.skills.map((skill) => (
                    <article key={skill.stage}><span>{skill.stage}</span><h3>{skill.name}</h3><p>{skill.outcome}</p></article>
                  ))}
                </div>

                <section className="coach-resource-section" aria-labelledby="coach-resources-title">
                  <div className="coach-section-heading"><p className="eyebrow">Learn and build</p><h2 id="coach-resources-title">Books, courses, site content, and a project</h2></div>
                  <div className="coach-resource-grid">
                    {valuePlan.resources.map((resource) => (
                      <article key={resource.kind}><span>{resource.kind}</span><h3>{resource.title}</h3><p>{resource.why}</p>{resource.href && <Link href={resource.href}>Open on-site content →</Link>}</article>
                    ))}
                  </div>
                </section>

                <section className="coach-weeks" aria-labelledby="coach-weeks-title">
                  <div className="coach-section-heading"><p className="eyebrow">30-day execution</p><h2 id="coach-weeks-title">Your four-week route</h2></div>
                  <div className="coach-week-list">
                    {valuePlan.weeks.map((week) => (
                      <article className="coach-week" key={week.week}>
                        <header><span>Week {week.week}</span><h3>{week.outcome}</h3></header>
                        <div>
                          {week.tasks.map((task) => (
                            <section className="coach-day-task" key={task.day}>
                              <span>{task.day}</span><h4>{task.title}</h4>
                              <p><strong>Done when:</strong> {task.doneWhen}</p>
                              <p className="coach-alternative"><strong>If blocked:</strong> {task.alternative}</p>
                            </section>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              </section>
            )}

            <section className="coach-history" aria-label="Coach answers">
              <div className="coach-history-heading"><p className="eyebrow">Your workspace</p><h2>Your previous guidance</h2></div>
              {!state.questions.length && <div className="coach-empty"><strong>No guidance yet</strong><p>Choose a recommended question above to get started.</p></div>}
              <div className="coach-answer-list">
                {state.questions.map((item) => (
                  <article className="panel" key={item.id}>
                    <span className="status-chip">{(item.intent_code || 'career_guidance').replaceAll('_', ' ')}</span>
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
