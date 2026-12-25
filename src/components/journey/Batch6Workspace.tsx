'use client';
import { rememberTool } from './ResumeAfterActivation';
import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { journeyErrorMessage } from '@/lib/journey-error-copy';

type ApiError = { code: string; message: string };
type Row = Record<string, unknown>;
type MockListItem = { id: string; career: string; interviewType: string; questionCount: number; status: string; version: number };
type MockFeedback = { structureCode: string; relevanceCode: string; specificityCode: string; evidenceQualityCode: string; summary?: string | null; strengths?: string[]; improvements?: string[] };
type MockItem = { question: { id: string; position: number; promptText: string; kind?: string }; answer: { answerText: string } | null; feedback: MockFeedback | null };
type MockSummary = { totalAnswers: number; clearStructure: number; focused: number; specific: number; evidencePresent: number; strengths: string[]; nextSteps: string[] };
type MockData = { etag?: string; $etag?: string; session: { career: string; interviewType: string; difficulty: string; status: string; questionCount: number; version: number }; current: MockItem | null; answered: MockItem[]; summary?: MockSummary | null };
type NegotiationComponent = { id?: string; componentType: string; amountMinor: number | null; currency: string; note?: string | null };
type NegotiationScenarioItem = { id?: string; scenarioType: string; content: { title: string; summary?: string; talkingPoints: string[] } };
type NegotiationScriptItem = { id: string; channel: 'email' | 'phone'; scriptText: string };
type NegotiationData = { etag?: string; $etag?: string; case: { caseName: string; role: string; currency: string; payPeriod: string; status: string; version: number }; components: NegotiationComponent[]; scenarios: NegotiationScenarioItem[]; scripts: NegotiationScriptItem[] };
const csrf = () => {
  const entry = document.cookie.split(';').map((item) => item.trim()).find((item) => item.startsWith('__aict_csrf='));
  return entry ? decodeURIComponent(entry.slice('__aict_csrf='.length)) : '';
};
const key = () => crypto.randomUUID();
async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(init.headers as Record<string, string> || {}) };
  if (init.body) { headers['Content-Type'] = 'application/json'; headers['X-CSRF-Token'] = csrf(); if (!headers['Idempotency-Key']) headers['Idempotency-Key'] = key(); }
  const response = await fetch(url, { credentials: 'same-origin', ...init, headers, cache: 'no-store' });
  const body = await response.json().catch(() => ({})) as { error?: ApiError; etag?: string } & T;
  if (!response.ok) throw body.error || { code: 'REQUEST_FAILED', message: 'The request could not be completed.' };
  const etag = response.headers.get('etag'); if (etag) body.etag = etag;
  return body;
}
function ErrorState({ error }: { error: ApiError }) { return <div className="resume-alert resume-alert-error" role="alert"><strong>Feature unavailable</strong><span>{journeyErrorMessage(error, 'The request could not be completed.')}</span></div>; }
function AccessState({ error, returnTo, onRetry }: { error: ApiError; returnTo: string; onRetry: () => void }) {
  if (error.code === 'AUTH_REQUIRED') return <section className="resume-state" role="alert"><h1>Sign in to start a private {returnTo.includes('mock-interviews') ? 'mock interview' : 'negotiation case'}.</h1><p>Your entries stay private to your account.</p><Link className="btn btn-primary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(returnTo)}`}>Sign in with Google</Link></section>;
  if (error.code === 'FEATURE_NOT_INCLUDED') return <section className="resume-state" role="alert"><h1>Resume Direction Pack required.</h1><p>This private tool is included with Resume Direction Pack.</p><Link className="btn btn-primary" href="/pricing">View Resume Direction Pack</Link></section>;
  if (error.code === 'ACTIVE_PLAN_REQUIRED') return <section className="resume-state" role="alert"><h1>Start your included Career Growth plan.</h1><p>Your pack is already available. Start or resume its included plan—do not purchase it again.</p><Link className="btn btn-primary" href="/growth" onClick={() => rememberTool(returnTo)}>Open Career Growth</Link></section>;
  return <section className="resume-state" role="alert"><h1>Access could not be verified.</h1><p>{journeyErrorMessage(error, 'Try verifying your access again.')}</p><button className="btn btn-primary" type="button" onClick={onRetry}>Retry access check</button></section>;
}
function MockReviewCard({ item }: { item: MockItem }) {
  return <article className="resume-review-card"><p className="eyebrow">Interviewer</p><h3>{item.question.promptText}</h3><p><strong>You:</strong> {item.answer?.answerText}</p>{item.feedback && <div className="resume-alert"><strong>Coach feedback</strong><span>{item.feedback.summary || `Structure: ${item.feedback.structureCode} · Relevance: ${item.feedback.relevanceCode} · Specificity: ${item.feedback.specificityCode} · Evidence: ${item.feedback.evidenceQualityCode}`}</span>{item.feedback.strengths?.map((text) => <span key={text}>✓ {text}</span>)}{item.feedback.improvements?.map((text) => <span key={text}>Next: {text}</span>)}</div>}</article>;
}
function mockStatusLabel(status: string) {
  return ({ draft: 'Not started', active: 'In progress', paused: 'Paused', completed: 'Completed' } as Record<string, string>)[status] || status;
}
function minor(value: string): number { const match = /^(-?\d+)(?:\.(\d{1,2}))?$/.exec(value.trim()); if (!match) throw new Error('Enter a valid amount with at most two decimals.'); return Number(match[1]) * 100 + Math.sign(Number(match[1]) || 1) * Number((match[2] || '').padEnd(2, '0')); }
function formatMinor(value: number | null, currency: string) { if (value === null) return 'Not entered'; return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value / 100); }

export function MockInterviewList() {
  const [data, setData] = useState<{ sessions: MockListItem[] }>(); const [error, setError] = useState<ApiError>();
  const [confirmingId, setConfirmingId] = useState<string>(); const [deletingId, setDeletingId] = useState<string>();
  const deleteKeysRef = useRef(new Map<string, string>()); const deleteTriggersRef = useRef(new Map<string, HTMLButtonElement>()); const confirmActionRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { api<{ sessions: MockListItem[] }>('/v1/mock-interviews').then(setData).catch(setError); }, []);
  useEffect(() => { if (confirmingId) confirmActionRef.current?.focus(); }, [confirmingId]);
  function cancelConfirmation() {
    const id = confirmingId; setConfirmingId(undefined);
    if (id) setTimeout(() => deleteTriggersRef.current.get(id)?.focus(), 0);
  }
  async function remove(item: MockListItem) {
    setDeletingId(item.id); setError(undefined);
    const requestKey = deleteKeysRef.current.get(item.id) || key(); deleteKeysRef.current.set(item.id, requestKey);
    try {
      await api(`/v1/mock-interviews/${encodeURIComponent(item.id)}`, { method: 'DELETE', headers: { 'If-Match': `"${item.version}"`, 'Idempotency-Key': requestKey }, body: '{}' });
      deleteKeysRef.current.delete(item.id);
      setData((current) => current ? { sessions: current.sessions.filter((session) => session.id !== item.id) } : current);
      setConfirmingId(undefined);
    } catch (caught) { setError(caught as ApiError); }
    finally { setDeletingId(undefined); }
  }
  return <main id="main" className="resume-shell"><header className="resume-hero"><div><p className="eyebrow">Private text practice</p><h1>Mock Interviews</h1><p>Practice 5–8 text questions one at a time. Feedback covers answer quality only.</p></div><Link className="btn btn-primary" href="/workspace/mock-interviews/new">New mock interview</Link></header><div className="resume-trust"><strong>Text only</strong><span>No voice, video, accent, emotion, personality, hiring, or employment-outcome prediction.</span></div>{error && <ErrorState error={error} />}<section className="resume-list">{data ? (data.sessions.length ? data.sessions.map((item) => <article className="mock-list-item" key={item.id}><Link className="resume-list-card" href={`/workspace/mock-interviews/${item.id}`}><div><h2>{item.career}</h2><p>{item.interviewType} · {item.questionCount} questions</p></div><span>{item.status}</span></Link><button ref={(element) => { if (element) deleteTriggersRef.current.set(item.id, element); else deleteTriggersRef.current.delete(item.id); }} className="mock-delete-trigger" type="button" aria-label={`Delete ${item.career}`} disabled={Boolean(deletingId)} onClick={() => setConfirmingId(item.id)}>Delete</button>{confirmingId === item.id && <div className="mock-delete-confirm" role="alertdialog" aria-labelledby={`delete-title-${item.id}`}><strong id={`delete-title-${item.id}`}>Delete this mock interview?</strong><p>This removes its questions, answers, and feedback. This can’t be undone.</p><div><button className="btn btn-secondary" type="button" disabled={deletingId === item.id} onClick={cancelConfirmation}>Cancel</button><button ref={confirmActionRef} className="btn mock-delete-danger" type="button" disabled={deletingId === item.id} onClick={() => void remove(item)}>{deletingId === item.id ? 'Deleting…' : 'Delete permanently'}</button></div></div>}</article>) : <div className="resume-empty" role="status" aria-labelledby="mock-interviews-empty-title"><h2 id="mock-interviews-empty-title">No mock interviews yet</h2><p>Practice 5–8 role-specific text questions one at a time, then review feedback on structure, relevance, specificity, and evidence.</p><p>Your completion summary will show what to practice next. This does not assess voice, accent, personality, or hiring outcomes.</p><Link className="btn btn-primary" href="/workspace/mock-interviews/new">Start a mock interview</Link></div>) : !error ? <p role="status">Loading mock interviews…</p> : null}</section></main>;
}
export function NewMockInterview() {
  const [career, setCareer] = useState(''); const [type, setType] = useState('behavioral'); const [difficulty, setDifficulty] = useState('standard'); const [count, setCount] = useState(6); const [error, setError] = useState<ApiError>(); const [saving, setSaving] = useState(false); const [accessReady, setAccessReady] = useState(false); const [accessError, setAccessError] = useState<ApiError>();
  const checkAccess = useCallback(() => { setAccessReady(false); setAccessError(undefined); void api<{ sessions: MockListItem[] }>('/v1/mock-interviews').then(() => setAccessReady(true)).catch(setAccessError); }, []);
  useEffect(() => { checkAccess(); }, [checkAccess]);
  async function submit(event: FormEvent) { event.preventDefault(); setSaving(true); setError(undefined); try { const result = await api<{ session: { id: string } }>('/v1/mock-interviews', { method: 'POST', body: JSON.stringify({ career, targetId: null, interviewType: type, difficulty, questionCount: count }) }); location.assign(`/workspace/mock-interviews/${result.session.id}`); } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); } }
  if (accessError) return <main id="main" className="resume-shell"><AccessState error={accessError} returnTo="/workspace/mock-interviews/new" onRetry={checkAccess} /></main>;
  if (!accessReady) return <main id="main" className="resume-shell"><p role="status">Verifying private mock interview access…</p></main>;
  return <main id="main" className="resume-shell"><section className="resume-panel"><p className="eyebrow">New private mock interview</p><h1>Set up text practice.</h1><p>You will answer 5–8 questions one at a time and receive feedback on structure, relevance, specificity, and evidence quality. A completion summary shows what to practice next.</p>{error && <ErrorState error={error} />}<form className="resume-form" onSubmit={submit}><label>Career or role<input value={career} onChange={(e) => setCareer(e.target.value)} maxLength={120} required /></label><label>Interview type<select value={type} onChange={(e) => setType(e.target.value)}><option value="behavioral">Behavioral</option><option value="situational">Situational</option><option value="role_specific">Role-specific</option></select></label><label>Difficulty<select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option value="standard">Standard</option><option value="advanced">Advanced</option></select></label><label>Question count<select value={count} onChange={(e) => setCount(Number(e.target.value))}>{[5,6,7,8].map((value) => <option key={value}>{value}</option>)}</select></label><button className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create text session'}</button></form><p className="resume-helper">Text only. This does not assess voice, accent, personality, or predict interview, hiring, or employment outcomes.</p></section></main>;
}
export function MockInterviewSession({ sessionId }: { sessionId: string }) {
  const [data, setData] = useState<MockData>();
  const [error, setError] = useState<ApiError>();
  const [answer, setAnswer] = useState('');
  const [draftRestored, setDraftRestored] = useState(false);
  const [pending, setPending] = useState(false);
  const [pendingKind, setPendingKind] = useState<'answer' | 'transition' | null>(null);
  const pendingRef = useRef(false);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const previousQuestionRef = useRef<string | undefined>(undefined);
  const draftKey = (questionId: string) => `mock-interview-draft:${sessionId}:${questionId}`;
  const load = useCallback(async () => {
    try {
      const result = await api<MockData>(`/v1/mock-interviews/${encodeURIComponent(sessionId)}`);
      setData(result); setError(undefined);
      const questionId = result.current?.question.id;
      const prefix = `mock-interview-draft:${sessionId}:`;
      for (let index = localStorage.length - 1; index >= 0; index -= 1) {
        const storedKey = localStorage.key(index);
        const currentDraftKey = questionId ? `${prefix}${questionId}` : '';
        const currentRequestKey = currentDraftKey ? `${currentDraftKey}:request-key` : '';
        if (storedKey?.startsWith(prefix) && storedKey !== currentDraftKey && storedKey !== currentRequestKey) localStorage.removeItem(storedKey);
      }
      const draft = questionId ? localStorage.getItem(`${prefix}${questionId}`) : null;
      setDraftRestored(Boolean(draft?.trim()));
      setAnswer(draft ?? result.current?.answer?.answerText ?? '');
    } catch (caught) { setError(caught as ApiError); }
  }, [sessionId]);
  useEffect(() => { void load(); }, [load]);
  const currentQuestionId = data?.current?.question.id;
  useEffect(() => {
    const previousQuestionId = previousQuestionRef.current;
    previousQuestionRef.current = currentQuestionId;
    if (previousQuestionId && currentQuestionId && previousQuestionId !== currentQuestionId) {
      requestAnimationFrame(() => {
        answerRef.current?.focus();
        answerRef.current?.scrollIntoView({ block: 'center' });
      });
    }
  }, [currentQuestionId]);
  async function mutate(path: string, body: Row, method = 'POST', idempotencyKey?: string) {
    if (!data || pendingRef.current) return false;
    pendingRef.current = true; setPending(true); setPendingKind(path === '/answers' ? 'answer' : 'transition'); setError(undefined);
    try {
      await api(`/v1/mock-interviews/${encodeURIComponent(sessionId)}${path}`, { method, headers: { 'If-Match': data.etag || data.$etag || `"${data.session.version}"`, ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) }, body: JSON.stringify(body) });
      await load(); return true;
    } catch (caught) { setError(caught as ApiError); return false; } finally { pendingRef.current = false; setPending(false); setPendingKind(null); }
  }
  async function submitTurn() {
    if (!data?.current || !answer.trim()) return;
    const questionId = data.current.question.id;
    const requestKey = `${draftKey(questionId)}:request-key`;
    const idempotencyKey = localStorage.getItem(requestKey) || key();
    localStorage.setItem(requestKey, idempotencyKey);
    const saved = await mutate('/answers', { questionId, answerText: answer, advance: true }, 'POST', idempotencyKey);
    if (saved) { localStorage.removeItem(draftKey(questionId)); localStorage.removeItem(requestKey); }
  }
  if (!data) return <main id="main" className="resume-shell">{error ? <><ErrorState error={error} /><button className="btn btn-secondary" onClick={() => void load()}>Reload session</button></> : <p role="status">Loading private practice…</p>}</main>;
  const current = data.current;
  const currentPosition = current ? Number(current.question.position) + 1 : 0;
  const answerWords = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  const latestAnswered = data.answered.at(-1);
  const previousAnswered = data.answered.slice(0, -1);
  return <main id="main" className="resume-shell mock-interview-session">
    <header className="resume-editor-head"><div><Link href="/workspace/mock-interviews">← Mock Interviews</Link><h1>{data.session.career}</h1><p>{data.session.interviewType} · {data.session.difficulty}</p></div><span className="resume-save-state">{pending ? 'Updating…' : mockStatusLabel(data.session.status)}</span></header>
    {error && <div><ErrorState error={error} /><button className="btn btn-secondary" onClick={() => void load()}>Reload session</button></div>}
    <div className="resume-trust"><strong>Private, adaptive text practice</strong><span>Your answer is evaluated locally for structure, relevance, specificity, and evidence. It does not predict an interview or employment outcome.</span></div>
    {data.session.status === 'draft' && <button className="btn btn-primary" disabled={pending} onClick={() => void mutate('/transitions', { action: 'start' })}>Start session</button>}
    {current && data.session.status !== 'completed' && <section className="resume-panel mock-answer-panel" aria-labelledby="mock-current-question"><div className="mock-progress-row"><p className="eyebrow">Question {currentPosition} of {data.session.questionCount}</p><span>{mockStatusLabel(data.session.status)}</span></div><div className="mock-progress" role="progressbar" aria-label="Interview progress" aria-valuemin={1} aria-valuemax={data.session.questionCount} aria-valuenow={currentPosition}><span style={{ width: `${Math.min(100, currentPosition / data.session.questionCount * 100)}%` }} /></div><h2 id="mock-current-question">{current.question.promptText}</h2><label className="mock-answer-field" htmlFor="mock-answer">Your answer</label><textarea ref={answerRef} id="mock-answer" className="mock-answer-input" rows={8} maxLength={6000} placeholder="Type your answer here. Use a specific example and explain the situation, what you did, and the result." aria-describedby="mock-answer-guidance mock-answer-status" value={answer} disabled={pending || data.session.status !== 'active'} onChange={(e) => { setAnswer(e.target.value); setDraftRestored(false); localStorage.setItem(draftKey(current.question.id), e.target.value); }} /><p id="mock-answer-guidance" className="mock-answer-guidance">Include a specific situation, your actions, and the result.</p><div id="mock-answer-status" className="mock-answer-meta" aria-live="polite"><span>{answer.trim() ? (draftRestored ? 'Draft restored from this device.' : 'Draft saved on this device.') : 'Enter an answer to continue.'}</span><span>{answerWords} {answerWords === 1 ? 'word' : 'words'}</span></div><div className="resume-actions mock-answer-actions">{data.session.status === 'active' && <><button className="btn btn-primary" disabled={pending || !answer.trim()} onClick={() => void submitTurn()}>{pendingKind === 'answer' ? 'Submitting…' : 'Submit answer'}</button><button className="btn btn-secondary" disabled={pending} onClick={() => void mutate('/transitions', { action: 'pause' })}>Pause</button></>}{data.session.status === 'paused' && <button className="btn btn-primary" disabled={pending} onClick={() => void mutate('/transitions', { action: 'resume' })}>Resume</button>}</div></section>}
    {data.session.status !== 'completed' && latestAnswered && <section className="resume-panel mock-latest-feedback" aria-label="Latest answer feedback"><p className="eyebrow">Answer reviewed{current ? `. Question ${currentPosition} is ready.` : '.'}</p><MockReviewCard item={latestAnswered} /></section>}
    {data.session.status !== 'completed' && previousAnswered.length > 0 && <details className="resume-panel mock-answer-history"><summary>Previous answers and feedback ({previousAnswered.length})</summary><div className="mock-answer-history-list">{previousAnswered.map((item) => <MockReviewCard item={item} key={item.question.id} />)}</div></details>}
    {data.session.status === 'completed' && data.summary && <section className="resume-panel"><p className="eyebrow">Interview complete</p><h2>Your practice summary</h2><p>{data.summary.totalAnswers} answers reviewed.</p><div className="resume-grid"><div><strong>{data.summary.clearStructure}/{data.summary.totalAnswers}</strong> <span>Clear structure</span></div><div><strong>{data.summary.specific}/{data.summary.totalAnswers}</strong> <span>Specific detail</span></div><div><strong>{data.summary.evidencePresent}/{data.summary.totalAnswers}</strong> <span>Evidence included</span></div></div><h3>What went well</h3><ul>{data.summary.strengths.map((strength) => <li key={strength}>{strength}</li>)}</ul><h3>What to practice next</h3><ul>{data.summary.nextSteps.map((step) => <li key={step}>{step}</li>)}</ul><Link className="btn btn-primary" href="/workspace/mock-interviews/new">Start another interview</Link></section>}
    {data.session.status === 'completed' && data.answered.length > 0 && <details className="resume-panel mock-answer-history"><summary>Review all answers and feedback ({data.answered.length})</summary><div className="mock-answer-history-list">{data.answered.map((item) => <MockReviewCard item={item} key={item.question.id} />)}</div></details>}
  </main>;
}

export function NegotiationList() {
  const [data, setData] = useState<{ cases: Row[] }>(); const [error, setError] = useState<ApiError>(); useEffect(() => { api<{ cases: Row[] }>('/v1/negotiation-cases').then(setData).catch(setError); }, []);
  return <main id="main" className="resume-shell"><header className="resume-hero"><div><p className="eyebrow">Private offer planning</p><h1>Negotiations</h1><p>Organize your offer facts, priorities, scenarios, and editable scripts.</p></div><Link className="btn btn-primary" href="/workspace/negotiations/new">New negotiation case</Link></header><div className="resume-trust"><strong>Your facts, not invented benchmarks</strong><span>No market value appears without a reliable source. Nothing is sent automatically.</span></div>{error && <ErrorState error={error} />}<section className="resume-list">{data ? (data.cases.length ? data.cases.map((item) => <Link className="resume-list-card" href={`/workspace/negotiations/${item.id}`} key={String(item.id)}><div><h2>{String(item.caseName)}</h2><p>{String(item.role)} · {String(item.currency)}</p></div><span>{String(item.status)}</span></Link>) : <div className="resume-empty" role="status" aria-labelledby="negotiations-empty-title"><h2 id="negotiations-empty-title">No negotiation cases yet</h2><p>Use an offer you received to organize the exact offer facts and your acceptable range before you respond.</p><p>Compare accept, counter, and non-cash scenarios, then edit private email and phone scripts. Nothing is sent automatically.</p><Link className="btn btn-primary" href="/workspace/negotiations/new">Plan my response</Link></div>) : !error ? <p role="status">Loading negotiation cases…</p> : null}</section></main>;
}
export function NewNegotiationCase() {
  const [form, setForm] = useState({ caseName: '', role: '', level: '', location: '', currency: 'USD', payPeriod: 'annual', base: '', bonus: '', equityNote: '', benefitsNote: '', ideal: '', minimum: '', priorities: '' }); const [error, setError] = useState<ApiError>(); const [saving, setSaving] = useState(false); const [accessReady, setAccessReady] = useState(false); const [accessError, setAccessError] = useState<ApiError>();
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [name]: e.target.value }) });
  const checkAccess = useCallback(() => { setAccessReady(false); setAccessError(undefined); void api<{ cases: Row[] }>('/v1/negotiation-cases').then(() => setAccessReady(true)).catch(setAccessError); }, []);
  useEffect(() => { checkAccess(); }, [checkAccess]);
  async function submit(event: FormEvent) { event.preventDefault(); setSaving(true); setError(undefined); try { const body = { caseName: form.caseName, role: form.role, level: form.level, location: form.location, currency: form.currency, payPeriod: form.payPeriod, baseMinor: minor(form.base), bonusMinor: form.bonus ? minor(form.bonus) : null, equityNote: form.equityNote, benefitsNote: form.benefitsNote, idealMinor: minor(form.ideal), minimumMinor: minor(form.minimum), nonCompensationPriorities: form.priorities }; const result = await api<{ case: { id: string } }>('/v1/negotiation-cases', { method: 'POST', body: JSON.stringify(body) }); location.assign(`/workspace/negotiations/${result.case.id}`); } catch (caught) { const apiError = caught as ApiError; setError(apiError?.code ? apiError : { code: 'INVALID_INPUT', message: caught instanceof Error ? caught.message : apiError.message }); } finally { setSaving(false); } }
  if (accessError) return <main id="main" className="resume-shell"><AccessState error={accessError} returnTo="/workspace/negotiations/new" onRetry={checkAccess} /></main>;
  if (!accessReady) return <main id="main" className="resume-shell"><p role="status">Verifying private negotiation access…</p></main>;
  return <main id="main" className="resume-shell"><section className="resume-panel"><p className="eyebrow">New private negotiation case</p><h1>Plan your response to an offer.</h1><p>Enter the amounts exactly as they appear in your offer. You can review everything before creating your negotiation plan.</p>{error && <ErrorState error={error} />}<form className="resume-form negotiation-setup-form" onSubmit={submit}><fieldset><legend>Your offer</legend><p className="resume-helper">Start with the written facts you received. Leave optional items blank rather than estimating.</p><label>Case name<input {...field('caseName')} required placeholder="e.g. Acme Product Manager offer" /></label><label>Role<input {...field('role')} required placeholder="e.g. Product Manager" /></label><div className="resume-targets"><label>Level<input {...field('level')} placeholder="e.g. Senior" /></label><label>Location<input {...field('location')} placeholder="e.g. New York or Remote" /></label><label>Currency<select aria-label="Currency" {...field('currency')}><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option><option>AUD</option></select></label><label>Pay period<select aria-label="Pay period" {...field('payPeriod')}><option value="annual">Annual</option><option value="monthly">Monthly</option><option value="hourly">Hourly</option></select></label><label>Base pay<input inputMode="decimal" {...field('base')} required placeholder="150000" /></label><label>Bonus<input inputMode="decimal" {...field('bonus')} placeholder="15000" /></label></div></fieldset><fieldset><legend>Your negotiation range</legend><p className="resume-helper">Use the same currency and pay period as the offer.</p><div className="resume-targets"><label>Ideal target<input inputMode="decimal" {...field('ideal')} required placeholder="165000" /></label><label>Minimum acceptable<input inputMode="decimal" {...field('minimum')} required placeholder="150000" /></label></div></fieldset><fieldset><legend>What matters besides pay</legend><p className="resume-helper">Add only the terms you actually want to discuss.</p><label>Equity facts<textarea {...field('equityNote')} placeholder="e.g. Grant size and vesting schedule in the offer" /></label><label>Benefits facts<textarea {...field('benefitsNote')} placeholder="e.g. PTO, health coverage, learning budget" /></label><label>Non-compensation priorities<textarea {...field('priorities')} placeholder="e.g. Remote days, start date, title, scope" /></label></fieldset><section className="resume-alert negotiation-output"><h2>Your private plan will include</h2><ul><li>Offer facts summary</li><li>Three negotiation scenarios</li><li>Editable email script</li><li>Editable phone talking points</li></ul><strong>Nothing is sent automatically.</strong></section><button className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create case'}</button></form></section></main>;
}
export function NegotiationCaseEditor({ caseId }: { caseId: string }) {
  const [data, setData] = useState<NegotiationData>(); const [error, setError] = useState<ApiError>(); const [scripts, setScripts] = useState<Record<string, string>>({}); const load = useCallback(() => api<NegotiationData>(`/v1/negotiation-cases/${encodeURIComponent(caseId)}`).then((result) => { setData(result); setScripts(Object.fromEntries(result.scripts.map((item) => [item.id, item.scriptText]))); }).catch(setError), [caseId]); useEffect(() => { load(); }, [load]);
  async function save() { if (!data) return; try { await api(`/v1/negotiation-cases/${encodeURIComponent(caseId)}/scripts`, { method: 'POST', headers: { 'If-Match': data.etag || data.$etag || `"${data.case.version}"` }, body: JSON.stringify({ scripts: data.scripts.map((item) => ({ id: item.id, scriptText: scripts[item.id] })) }) }); await load(); } catch (caught) { setError(caught as ApiError); } }
  if (!data) return <main id="main" className="resume-shell">{error ? <ErrorState error={error} /> : <p role="status">Loading private case…</p>}</main>;
  return <main id="main" className="resume-shell"><header className="resume-editor-head"><div><Link href="/workspace/negotiations">← Negotiations</Link><h1>{data.case.caseName}</h1><p>{data.case.role} · {data.case.currency} · {data.case.payPeriod}</p></div><span className="resume-save-state">{data.case.status}</span></header>{error && <ErrorState error={error} />}<div className="resume-trust"><strong>No automatic delivery</strong><span>Scripts are editable drafts and are not sent automatically by email, message, or phone.</span></div><section className="resume-panel"><h2>Offer facts</h2>{data.components.map((item) => <p key={item.id || item.componentType}><strong>{item.componentType}:</strong> {formatMinor(item.amountMinor, item.currency)} {item.note || ''}</p>)}<div className="resume-alert"><strong>Market value not shown</strong><span>A reliable source is not available in this private case, so no market estimate or percentile is displayed.</span></div></section><section className="resume-panel"><h2>Three scenarios</h2><div className="resume-grid">{data.scenarios.map((item) => <article className="resume-card" key={item.id || item.scenarioType}><h3>{item.content.title}</h3><p>{item.content.summary}</p><ul>{item.content.talkingPoints.map((point) => <li key={point}>{point}</li>)}</ul></article>)}</div></section><section className="resume-panel"><h2>Editable script drafts</h2>{data.scripts.map((item) => <label key={item.id}>{item.channel === 'email' ? 'Email script draft' : 'Phone script draft'}<textarea rows={7} value={scripts[item.id] || ''} onChange={(e) => setScripts({ ...scripts, [item.id]: e.target.value })} /></label>)}<button className="btn btn-primary" onClick={save}>Save script drafts</button><p className="resume-helper">Nothing is delivered unless you copy and send it yourself.</p></section></main>;
}
