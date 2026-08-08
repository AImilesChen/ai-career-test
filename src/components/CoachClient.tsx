'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { buildCoachValuePlan } from '@/lib/coach-value-plan';
import { SafeStructuredText } from '@/components/SafeStructuredText';

type CoachSession = {
  id: string;
  intentCode: string;
  state: 'clarifying' | 'generating' | 'follow_up_available' | 'completed' | 'failed' | 'revoked';
  guidance: string | null;
  clarificationPrompt: string | null;
  clarificationUsed: boolean;
  followUpUsed: boolean;
  followUpAnswer: string | null;
};
type CoachState = {
  access: 'active' | 'locked';
  quota: { used: number; reserved: number; limit: number };
  context?: { topCareer: string | null; otherMatches: string[]; strongestSignal: string | null };
  sessions?: CoachSession[];
  questions?: Array<{ id: string; status: string; answer?: string | null; intent_code?: string }>;
};


const intentLabels: Record<string, string> = {
  career_transition: 'Career transition', skill_development: 'Skill development', career_exploration: 'Career exploration',
  interview_preparation: 'Interview preparation', action_planning: 'Action planning', needs_clarification: 'Clarifying your goal',
};
const strongestSignalLabels: Record<string, string> = {
  interests: 'the work that naturally holds your interest', personality: 'the way you prefer to work',
  values: 'what you want work to provide', skills: 'the strengths you can build on now',
};
const sessionStateLabels: Record<CoachSession['state'], string> = {
  clarifying: 'Needs clarification', generating: 'Generating guidance', follow_up_available: 'Follow-up included',
  completed: 'Session complete', failed: 'Needs a new start', revoked: 'Access revoked',
};

function normalizedSessions(state: CoachState | null): CoachSession[] {
  if (state?.sessions?.length) return state.sessions;
  return (state?.questions || []).map((question) => ({
    id: question.id,
    intentCode: question.intent_code || 'career_exploration',
    state: question.status === 'answered' ? 'follow_up_available' : question.status === 'processing' ? 'generating' : 'failed',
    guidance: question.answer || null,
    clarificationPrompt: null,
    clarificationUsed: false,
    followUpUsed: false,
    followUpAnswer: null,
  }));
}

export function CoachClient({ assessmentId }: { assessmentId: string }) {
  const [state, setState] = useState<CoachState | null>(null);
  const [question, setQuestion] = useState('');
  const [turnInputs, setTurnInputs] = useState<Record<string, string>>({});
  const [turnErrors, setTurnErrors] = useState<Record<string, { action: 'clarify' | 'follow_up'; message: string }>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [pendingTurn, setPendingTurn] = useState<{ action: 'start' | 'clarify' | 'follow_up'; sessionId?: string } | null>(null);
  const [syncPending, setSyncPending] = useState<{ action: 'start' | 'clarify' | 'follow_up'; sessionId?: string } | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [planResult, setPlanResult] = useState<{ id?: string; message?: string; error?: string }>({});
  const planIdempotencyKey = useRef<string>('');
  const coachIdempotencyKey = useRef<string>('');
  const followUpHeadingRefs = useRef(new Map<string, HTMLHeadingElement>());
  const [focusFollowUpId, setFocusFollowUpId] = useState<string | null>(null);

  const load = useCallback(async (background = false) => {
    if (!background) setLoading(true);
    setError('');
    try {
      const response = await fetch(`/v1/coach?assessmentId=${encodeURIComponent(assessmentId)}`, { cache: 'no-store' });
      const data = await response.json() as CoachState & { error?: { message?: string } };
      if (!response.ok) throw new Error(data.error?.message || 'Unable to load Career Coach.');
      setState(data);
      return true;
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load Career Coach.');
      return false;
    } finally { if (!background) setLoading(false); }
  }, [assessmentId]);
  useEffect(() => { void load(); }, [load]);

  const context = state?.context;
  const topCareer = context?.topCareer || 'your leading career direction';
  const starters = [
    `Which skills should I learn first for ${topCareer}?`,
    `Create a 30-day action plan to start moving toward ${topCareer}.`,
    `How can I compare ${topCareer} with my other career options?`,
    `How should I prepare for a ${topCareer} interview?`,
    `How can I use my transferable strengths to make a career transition into ${topCareer}?`,
  ];
  const sessions = normalizedSessions(state);
  const hasAnsweredQuestion = sessions.some((session) => Boolean(session.guidance));
  const valuePlan = hasAnsweredQuestion ? buildCoachValuePlan(topCareer) : null;
  useEffect(() => {
    if (!focusFollowUpId || !sessions.some((session) => session.id === focusFollowUpId && session.followUpAnswer)) return;
    const heading = followUpHeadingRefs.current.get(focusFollowUpId);
    heading?.focus();
    heading?.scrollIntoView?.({ block: 'center' });
    setFocusFollowUpId(null);
  }, [focusFollowUpId, sessions]);

  const submitSession = async (action: 'start' | 'clarify' | 'follow_up', message: string, sessionId?: string) => {
    if (!message.trim() || syncPending) return;
    setSubmitting(true); setPendingTurn({ action, sessionId }); setError('');
    if (sessionId) setTurnErrors((current) => { const next = { ...current }; delete next[sessionId]; return next; });
    try {
      if (!coachIdempotencyKey.current) coachIdempotencyKey.current = crypto.randomUUID();
      const response = await fetch('/v1/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': coachIdempotencyKey.current },
        body: JSON.stringify({ action, assessmentId, ...(sessionId ? { sessionId } : {}), message }),
      });
      const data = await response.json() as { error?: { message?: string; code?: string } };
      if (!response.ok) {
        if (response.status < 500) {
          if (data.error?.code !== 'idempotency_in_progress') coachIdempotencyKey.current = '';
        }
        throw new Error(data.error?.message || 'Unable to continue this coaching session.');
      }
      setSyncPending({ action, sessionId });
      const synced = await load(true);
      if (synced) {
        coachIdempotencyKey.current = '';
        setSyncPending(null);
        if (action === 'start') setQuestion('');
        if (sessionId) setTurnInputs((current) => ({ ...current, [sessionId]: '' }));
        if (action === 'follow_up' && sessionId) setFocusFollowUpId(sessionId);
      } else {
        setError('Your action was accepted, but the latest session status could not be reloaded. Use Retry status before submitting again.');
      }
    } catch (submitError) {
      const message = submitError instanceof Error ? submitError.message : 'Unable to continue this coaching session.';
      if (sessionId && action !== 'start') setTurnErrors((current) => ({ ...current, [sessionId]: { action, message } }));
      else setError(message);
    } finally { setSubmitting(false); setPendingTurn(null); }
  };
  const submit = async (event: FormEvent) => { event.preventDefault(); await submitSession('start', question); };
  const retryStatus = async () => {
    const synced = await load(true);
    if (!synced || !syncPending) return;
    coachIdempotencyKey.current = '';
    if (syncPending.action === 'start') setQuestion('');
    if (syncPending.sessionId) setTurnInputs((current) => ({ ...current, [syncPending.sessionId!]: '' }));
    if (syncPending.action === 'follow_up' && syncPending.sessionId) setFocusFollowUpId(syncPending.sessionId);
    setSyncPending(null);
  };

  const addToPlan = async (targetCareerId: string) => {
    setPlanBusy(true); setPlanResult({});
    try {
      if (!planIdempotencyKey.current) planIdempotencyKey.current = crypto.randomUUID();
      const response = await fetch('/v1/growth/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': planIdempotencyKey.current },
        body: JSON.stringify({ targetCareerId, durationDays: 30, cadence: 'balanced', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', source: 'coach', assessmentId }),
      });
      const body = await response.json() as { plan?: { id?: string }; error?: { code?: string; message?: string } };
      if (!response.ok || !body.plan?.id) {
        if (body.error?.code === 'ACTIVE_PLAN_EXISTS') { setPlanResult({ error: 'You already have an active plan. Open Career Growth to review it before adding another.' }); return; }
        throw new Error(body.error?.message || 'This advice could not be added to a plan.');
      }
      setPlanResult({ id: body.plan.id, message: 'Added to your private 30-day plan.' });
    } catch (cause) { setPlanResult({ error: cause instanceof Error ? cause.message : 'This advice could not be added to a plan.' }); }
    finally { setPlanBusy(false); }
  };

  if (loading) return <main id="main" className="coach-main"><div className="shell coach-shell"><div className="coach-loading" role="status">Loading your career context…</div></div></main>;
  if (error && !state) return <main id="main" className="coach-main"><div className="shell coach-shell"><div className="coach-error" role="alert"><strong>Career Coach did not load</strong><p>{error}</p><button className="btn btn-primary" onClick={() => void load()}>Retry loading Career Coach</button></div></div></main>;
  if (!state || state.access === 'locked') return <main id="main" className="coach-main"><div className="shell coach-shell"><div className="coach-locked"><p className="eyebrow">Career Coach</p><h1>Unlock guidance tied to your assessment</h1><p>Purchase the Full Career Report to use five private structured coaching sessions based on safe, limited assessment signals.</p><Link className="btn btn-primary" href={`/checkout?plan=report&assessment_id=${encodeURIComponent(assessmentId)}`}>View report access</Link></div></div></main>;

  const remaining = Math.max(0, state.quota.limit - state.quota.used - state.quota.reserved);
  return (
    <main id="main" className="coach-main">
      <div className="shell coach-shell">
        <header className="coach-hero">
          <div><p className="eyebrow">Your private career workspace</p><h1>Career Coach</h1><p className="coach-lead">Turn your assessment into a focused career decision and a practical next move.</p></div>
          <div className="coach-quota" aria-live="polite"><strong>{remaining} sessions remaining</strong><span>Each session includes your opening question, up to one clarification, structured guidance, and one follow-up.</span></div>
        </header>

        <section className="coach-context-card" aria-labelledby="coach-context-title">
          <div><p className="eyebrow">Based on this assessment</p><h2 id="coach-context-title">Your current career context</h2></div>
          <div className="coach-context-primary"><span>Top direction</span><strong>{context?.topCareer || 'Your assessment result'}</strong></div>
          {context?.otherMatches?.length ? <p><strong>Also worth comparing:</strong> {context.otherMatches.join(' · ')}</p> : null}
          {context?.strongestSignal ? <p><strong>Strongest signal:</strong> {strongestSignalLabels[context.strongestSignal] || context.strongestSignal}</p> : null}
        </section>

        <div className="coach-start-grid">
          <section className="coach-guidance panel" aria-labelledby="coach-guidance-title">
            <p className="eyebrow">Start with a goal</p><h2 id="coach-guidance-title">What would you like help with today?</h2><p>{remaining < 1 ? 'All five new sessions are used. Any included follow-up remains available in your session history.' : 'Choose a question to edit, or write your own below.'}</p>
            <div className="coach-starters" aria-label="Recommended career questions">{starters.map((starter) => <button type="button" key={starter} disabled={remaining < 1} onClick={() => { setQuestion(starter); document.getElementById('coach-question')?.focus(); }}>{starter}<span aria-hidden="true">→</span></button>)}</div>
          </section>
          <aside className="coach-output-preview" aria-labelledby="coach-output-title">
            <p className="eyebrow">Inside one session</p><h2 id="coach-output-title">What you will get</h2>
            <ol><li><span>1</span><div><strong>A focused response</strong><p>Guidance matched to the kind of help you choose.</p></div></li><li><span>2</span><div><strong>Assessment-informed context</strong><p>Relevant signals without exposing your raw answers.</p></div></li><li><span>3</span><div><strong>Three practical next steps</strong><p>Concrete actions you can apply after the session.</p></div></li><li><span>4</span><div><strong>One included follow-up</strong><p>Clarify how to apply the guidance without spending another session.</p></div></li></ol>
            <p className="coach-disclaimer">AI-assisted career exploration—not certified or professional career counseling, and not a promise of employment.</p>
          </aside>
        </div>

        <section className="coach-composer panel" aria-labelledby="coach-compose-title">
          <div className="coach-composer-heading"><div><p className="eyebrow">Start a structured session</p><h2 id="coach-compose-title">Your career question</h2></div><span>{question.length}/2000</span></div>
          <form onSubmit={submit}><label className="sr-only" htmlFor="coach-question">Your career question</label><textarea id="coach-question" rows={5} maxLength={2000} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={`Example: Which skills should I build first for ${topCareer}?`} disabled={remaining < 1} required />
            <div className="coach-composer-actions"><details><summary>Your question stays private</summary><p>Your exact words stay on our system. The AI receives only a safe intent category and limited assessment signals—not your raw message, identity, answers, résumé, or files. Career Coach session records are designed to expire after 30 days. <Link href="/privacy">Privacy Policy</Link>.</p></details><button className="btn btn-primary" disabled={submitting || Boolean(syncPending) || !question.trim() || remaining < 1}>{pendingTurn?.action === 'start' ? 'Preparing guidance…' : remaining < 1 ? 'All five sessions used' : 'Start my coaching session'}</button></div>
            {remaining < 1 ? <p className="coach-session-note">All five sessions are used. You can still use any included follow-up shown in an existing session.</p> : null}
          </form>
        </section>
        {submitting ? <div className="coach-inline-status" role="status" aria-live="polite">One coaching action is processing. Other session actions are temporarily paused.</div> : null}
        {error ? <div className="coach-inline-error" role="alert">{error} {state ? <button className="btn btn-secondary" type="button" onClick={() => void (syncPending ? retryStatus() : load(true))}>Retry status</button> : null}</div> : null}

        <section className="coach-history" aria-label="Coaching sessions">
          <div className="coach-history-heading"><p className="eyebrow">Your workspace</p><h2>Your coaching sessions</h2></div>
          {!sessions.length ? <div className="coach-empty"><strong>No sessions yet</strong><p>Choose a recommended question above to get started.</p></div> : null}
          <div className="coach-answer-list">{sessions.map((session) => (
            <article className="coach-answer-card" key={session.id}>
              <div className="coach-answer-meta"><span>{intentLabels[session.intentCode] || 'Career guidance'}</span><span>{sessionStateLabels[session.state]}</span></div>
              {session.guidance ? <SafeStructuredText value={session.guidance} className="coach-generated-guidance" /> : null}
              {session.state === 'generating' ? <div className="coach-session-status"><p role="status">Generating your structured guidance…</p><button className="btn btn-secondary" type="button" disabled={submitting} onClick={() => void load(true)}>Refresh session status</button></div> : null}
              {session.state === 'failed' ? <div className="coach-session-status coach-session-failed"><p>This failed attempt did not use one of your five sessions.</p>{remaining > 0 ? <button className="btn btn-secondary" type="button" onClick={() => document.getElementById('coach-question')?.focus()}>Start a new session</button> : null}</div> : null}
              {session.state === 'clarifying' && session.clarificationPrompt ? <div className="coach-session-turn" aria-busy={pendingTurn?.sessionId === session.id}><strong>{session.clarificationPrompt}</strong><label className="sr-only" htmlFor={`clarify-${session.id}`}>Clarification for coaching session</label><textarea id={`clarify-${session.id}`} rows={3} maxLength={2000} value={turnInputs[session.id] || ''} onChange={(event) => setTurnInputs((current) => ({ ...current, [session.id]: event.target.value }))} />{turnErrors[session.id]?.action === 'clarify' ? <div className="coach-turn-error" role="alert" aria-label="Clarification could not be prepared"><p>{turnErrors[session.id].message}</p><p>This clarification is still available.</p><button className="btn btn-secondary" type="button" disabled={submitting || Boolean(syncPending) || !(turnInputs[session.id] || '').trim()} onClick={() => void submitSession('clarify', turnInputs[session.id] || '', session.id)}>Try clarification again</button></div> : null}<button className="btn btn-primary" type="button" disabled={submitting || Boolean(syncPending) || !(turnInputs[session.id] || '').trim()} onClick={() => void submitSession('clarify', turnInputs[session.id] || '', session.id)}>{pendingTurn?.action === 'clarify' && pendingTurn.sessionId === session.id ? 'Preparing guidance…' : 'Continue this session'}</button>{pendingTurn?.action === 'clarify' && pendingTurn.sessionId === session.id ? <span className="sr-only" role="status" aria-live="polite">Preparing guidance.</span> : null}</div> : null}
              {session.state === 'follow_up_available' ? <div className="coach-session-turn" aria-busy={pendingTurn?.sessionId === session.id}><strong>One follow-up is included in this session.</strong><label className="sr-only" htmlFor={`follow-${session.id}`}>Follow-up for coaching session</label><textarea id={`follow-${session.id}`} rows={3} maxLength={2000} value={turnInputs[session.id] || ''} onChange={(event) => setTurnInputs((current) => ({ ...current, [session.id]: event.target.value }))} />{turnErrors[session.id]?.action === 'follow_up' ? <div className="coach-turn-error" role="alert" aria-label="Follow-up could not be prepared"><p>{turnErrors[session.id].message}</p><p>Your included follow-up is still available.</p><button className="btn btn-secondary" type="button" disabled={submitting || Boolean(syncPending) || !(turnInputs[session.id] || '').trim()} onClick={() => void submitSession('follow_up', turnInputs[session.id] || '', session.id)}>Try follow-up again</button></div> : null}<button className="btn btn-secondary" type="button" disabled={submitting || Boolean(syncPending) || !(turnInputs[session.id] || '').trim()} onClick={() => void submitSession('follow_up', turnInputs[session.id] || '', session.id)}>{pendingTurn?.action === 'follow_up' && pendingTurn.sessionId === session.id ? 'Preparing follow-up…' : 'Ask my included follow-up'}</button>{pendingTurn?.action === 'follow_up' && pendingTurn.sessionId === session.id ? <span className="sr-only" role="status" aria-live="polite">Preparing follow-up.</span> : null}</div> : null}
              {session.followUpAnswer ? <div className="coach-follow-up-answer"><span>Follow-up used</span><h3 ref={(element) => { if (element) followUpHeadingRefs.current.set(session.id, element); else followUpHeadingRefs.current.delete(session.id); }} tabIndex={-1}>Your follow-up guidance</h3><SafeStructuredText value={session.followUpAnswer} headingLevel={4} /></div> : null}
            </article>
          ))}</div>
        </section>

        {valuePlan ? <section className="coach-value-plan" aria-labelledby="coach-value-plan-title">
          <div className="coach-value-heading">
            <div><p className="eyebrow">Career-specific route</p><h2 id="coach-value-plan-title">{valuePlan.careerLabel} skill route</h2><p>Use this as a focused sequence—not a checklist you must finish all at once.</p></div>
            <div className="coach-plan-action"><button className="btn btn-primary" type="button" disabled={planBusy || Boolean(planResult.id)} onClick={() => void addToPlan(valuePlan.targetCareerId)}>{planBusy ? 'Adding to your plan…' : planResult.id ? 'Added to 30-day plan' : 'Add this advice to my 30-day plan'}</button><span>This creates a private draft you can review before activating.</span></div>
          </div>
          {planResult.message && planResult.id ? <div className="coach-plan-success" role="status"><strong>{planResult.message}</strong><Link href={`/growth/plans/${planResult.id}`}>Open my 30-day plan</Link></div> : null}
          {planResult.error ? <div className="resume-alert resume-alert-error" role="alert">{planResult.error} <Link href="/growth">Open Career Growth</Link></div> : null}
          <div className="coach-skill-grid">{valuePlan.skills.map((skill) => <article key={skill.stage}><span>{skill.stage}</span><h3>{skill.name}</h3><p>{skill.outcome}</p></article>)}</div>
          <section className="coach-resource-section" aria-labelledby="coach-resources-title"><div className="coach-section-heading"><p className="eyebrow">Learn and build</p><h2 id="coach-resources-title">Books, courses, site content, and a project</h2></div><div className="coach-resource-grid">{valuePlan.resources.map((resource) => <article key={resource.kind}><span>{resource.kind}</span><h3>{resource.title}</h3><p>{resource.why}</p>{resource.href ? <Link href={resource.href}>Open on-site content →</Link> : null}</article>)}</div></section>
          <section className="coach-weeks" aria-labelledby="coach-weeks-title"><div className="coach-section-heading"><p className="eyebrow">30-day execution</p><h2 id="coach-weeks-title">Your four-week route</h2></div><div className="coach-week-list">{valuePlan.weeks.map((week) => <article className="coach-week" key={week.week}><header><span>Week {week.week}</span><h3>{week.outcome}</h3></header><div>{week.tasks.map((task) => <section className="coach-day-task" key={task.day}><span>{task.day}</span><h4>{task.title}</h4><p><strong>Done when:</strong> {task.doneWhen}</p><p className="coach-alternative"><strong>If blocked:</strong> {task.alternative}</p></section>)}</div></article>)}</div></section>
        </section> : null}
      </div>
    </main>
  );
}
