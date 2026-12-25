'use client';
import { rememberTool } from './ResumeAfterActivation';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { journeyErrorMessage } from '@/lib/journey-error-copy';

type ApiError = Error & { code?: string; status?: number };
type Practice = { id: string; catalogItemId: string; catalogItemVersion: number; targetId: string | null; questionTitle: string | null; questionType: string | null; targetRoleTitle: string | null; status: string; version: number; answer: string; reflection: string; createdAt: string; updatedAt: string };
type PracticeQuestion = { id: string; version: number; title: string; interviewType: 'behavioral' | 'situational' | 'role-specific' };
type PracticeTarget = { targetId: string; targetType: 'career' | 'job'; careerEntryId: string | null; roleTitle: string; companyName: string | null; version: number; updatedAt: string };
type Action = { id: string; planId: string; title: string; status: string };
type TaskLink = { id: string; sourceId: string; growthPlanId: string; growthActionId: string; label: string; actionTitle: string; catalogItemId: string; createdAt: string };

const key = () => crypto.randomUUID();
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', ...init, headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers } });
  const payload = await response.json().catch(() => ({})) as { error?: { code?: string; message?: string } };
  if (!response.ok) throw Object.assign(new Error(payload.error?.message || 'Private practice request failed.'), { code: payload.error?.code, status: response.status });
  return payload as T;
}
function ErrorState({ error, returnTo }: { error: ApiError; returnTo: string }) {
  if (error.code === 'AUTH_REQUIRED') return <section className="practice-state" role="alert"><h1>{returnTo === '/workspace/action-links' ? 'Sign in to manage linked tasks.' : 'Sign in to practice privately.'}</h1><p>Your answers and reflections stay in your account and are never published.</p><Link className="btn btn-primary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(returnTo)}`}>Sign in with Google</Link></section>;
  if (error.code === 'FEATURE_NOT_INCLUDED') return <section className="practice-state" role="alert"><h1>Resume Direction Pack required</h1><p>Resume Direction Pack is required for private interview practice.</p><Link className="btn btn-primary" href="/pricing">View Resume Direction Pack</Link></section>;
  if (error.code === 'ACTIVE_PLAN_REQUIRED') return <section className="practice-state" role="alert"><h1>Start your included Career Growth plan</h1><p>Your Resume Direction Pack is already available. Start or resume its included 90-day Career Growth plan—do not purchase it again.</p><Link className="btn btn-primary" href="/growth" onClick={() => rememberTool(returnTo)}>Open Career Growth</Link></section>;
  return <section className="practice-state" role="alert"><h1>Private practice is unavailable.</h1><p>{journeyErrorMessage(error, 'Private practice could not be loaded.')}</p><Link className="btn btn-secondary" href="/interview-prep">Browse interview preparation</Link></section>;
}

type MockSession = { id: string; career?: string | null; interviewType: string; difficulty: string; status: 'draft' | 'active' | 'paused' | 'completed'; currentQuestion: number; questionCount: number; version: number; createdAt: string; updatedAt: string };
type PracticeStage = 'Draft' | 'Answer saved' | 'Reflection saved';

function practiceStage(item: Practice): PracticeStage {
  if (!item.answer.trim()) return 'Draft';
  if (!item.reflection.trim()) return 'Answer saved';
  return 'Reflection saved';
}

export function PracticeList() {
  const [items, setItems] = useState<Practice[] | null>(null);
  const [mockSessions, setMockSessions] = useState<MockSession[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(async () => {
    try {
      const [practiceValue, mockValue] = await Promise.all([
        api<{ practices: Practice[] }>('/v1/interview-practices'),
        api<{ sessions: MockSession[] }>('/v1/mock-interviews'),
      ]);
      setItems(practiceValue.practices);
      setMockSessions(mockValue.sessions);
    } catch (nextError) {
      setError(nextError as ApiError);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function remove(id: string) {
    if (!confirm('Delete this private practice and its action links?')) return;
    await api(`/v1/interview-practices/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Idempotency-Key': key() }, body: '{}' });
    setItems((current) => current?.filter((item) => item.id !== id) || []);
  }
  async function removeMock(id: string, version: number) {
    if (!confirm('Delete this mock interview, including its questions, answers, and feedback? This can’t be undone.')) return;
    await api(`/v1/mock-interviews/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': key() }, body: '{}' });
    setMockSessions((current) => current.filter((session) => session.id !== id));
  }
  if (error && !items) return <main id="main" className="practice-shell"><ErrorState error={error} returnTo="/workspace/interview-practice" /></main>;
  if (!items) return <main id="main" className="practice-shell"><p role="status">Loading interview practice…</p></main>;
  const staged = items.map((item) => ({ item, stage: practiceStage(item) }));
  const focusActivities = staged.map(({ item, stage }) => ({
    kind: 'focused' as const,
    id: item.id,
    title: item.questionTitle || 'Interview question',
    meta: `${item.targetRoleTitle || 'Role not set'} · ${item.questionType ? item.questionType.replace('-', ' ') : 'focused question'}`,
    updatedAt: item.updatedAt,
    stage,
    href: `/workspace/interview-practice/${item.id}`,
    actionLabel: stage === 'Draft' ? 'Continue draft' : stage === 'Answer saved' ? 'Add reflection' : 'Review answer',
  }));
  const mockActivities = mockSessions.map((session) => ({
    kind: 'mock' as const,
    id: session.id,
    title: session.career ? `${session.career} mock interview` : 'Text mock interview',
    meta: `${session.questionCount} questions · ${session.interviewType.replace('-', ' ')}`,
    updatedAt: session.updatedAt,
    stage: session.status === 'completed' ? 'Completed' : session.status === 'paused' ? 'Paused' : session.status === 'active' ? 'In progress' : 'Draft',
    href: `/workspace/mock-interviews/${session.id}`,
    actionLabel: session.status === 'completed' ? 'Review interview' : 'Continue interview',
    version: session.version,
  }));
  const activities = [...focusActivities, ...mockActivities].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const continuation = activities.find((activity) => activity.kind === 'focused' ? activity.stage !== 'Reflection saved' : activity.stage !== 'Completed');
  const recent = showAll ? activities : activities.slice(0, 3);
  const recommendation = continuation
    ? continuation.kind === 'mock'
      ? { title: 'Continue your mock interview', copy: `Return to “${continuation.title}” before starting another session.`, label: continuation.actionLabel, href: continuation.href }
      : continuation.stage === 'Answer saved'
        ? { title: 'Reflect on your saved answer', copy: `Add a private reflection to “${continuation.title}” while the example is still fresh.`, label: 'Add reflection', href: continuation.href }
        : { title: 'Finish your saved draft', copy: `Continue “${continuation.title}” while the example is still fresh.`, label: 'Continue draft', href: continuation.href }
    : activities.length
      ? { title: 'Try a complete interview', copy: 'You have no unfinished practice. Test your answers across a 5–8 question text interview.', label: 'Run a mock interview', href: '/workspace/mock-interviews/new' }
      : { title: 'Start with one focused question', copy: 'Build one specific answer and use the STAR self-check before moving to a complete interview.', label: 'Practice one question', href: '/workspace/interview-practice/new' };
  return <main id="main" className="practice-shell">
    <div className="practice-dashboard-head">
      <header className="practice-hero"><div><span className="growth-eyebrow">Private workspace</span><h1>Interview practice</h1><p>Choose one focused question or run a complete text interview.</p></div></header>
      <aside className="practice-summary" aria-label="Practice summary">
        <span className="growth-eyebrow">Practice summary</span>
        <dl>
          <div><dt>Focused answers saved</dt><dd><strong>{items.filter((item) => item.answer.trim()).length}</strong></dd></div>
          <div><dt>Mock interviews completed</dt><dd><strong>{mockSessions.filter((session) => session.status === 'completed').length}</strong></dd></div>
          <div><dt>Answers without reflection</dt><dd><strong>{staged.filter(({ stage }) => stage === 'Answer saved').length}</strong></dd></div>
          <div><dt>Last practice</dt><dd><strong>{activities[0]?.updatedAt.slice(0, 10) || 'No activity yet'}</strong></dd></div>
        </dl>
      </aside>
    </div>
    {continuation && <section className="practice-continue" aria-labelledby="continue-practice-title">
      <div><span className="growth-eyebrow">Resume your work</span><h2 id="continue-practice-title">Continue where you left off</h2><p>{continuation.title} · {continuation.meta}</p><span className="practice-status">{continuation.stage}</span></div>
      <div className="practice-actions"><Link className="btn btn-primary" href={continuation.href}>{continuation.actionLabel}</Link><a className="btn btn-secondary" href="#practice-modes">Start something new</a></div>
    </section>}
    <section id="practice-modes" className="practice-mode-section" aria-labelledby="practice-modes-title">
      <div className="practice-section-head"><div><span className="growth-eyebrow">Start new practice</span><h2 id="practice-modes-title">Choose the practice that fits today.</h2></div></div>
      <div className="practice-mode-grid">
        <article className="practice-card practice-mode-card"><span>Focused practice</span><h3>One reviewed question</h3><p>Best when you have limited time or want to strengthen one weak answer.</p><ul><li>Choose one reviewed question</li><li>Write your answer</li><li>Use the STAR self-check</li></ul><Link className="btn btn-primary" href="/workspace/interview-practice/new">Practice one question</Link></article>
        <article className="practice-card practice-mode-card"><span>5–8 questions</span><h3>Text mock interview</h3><p>Best when you want to test several answers in one structured practice session.</p><ul><li>Answer 5–8 text questions</li><li>Review answer-quality feedback</li><li>See what to practice next</li></ul><Link className="btn btn-secondary" href="/workspace/mock-interviews/new">Run a mock interview</Link></article>
      </div>
    </section>
    <section className="practice-recommendation" aria-labelledby="practice-recommendation-title"><span className="growth-eyebrow">Recommended next step</span><h2 id="practice-recommendation-title">Recommended next step</h2><h3>{recommendation.title}</h3><p>{recommendation.copy}</p><Link className="btn btn-primary" href={recommendation.href}>{recommendation.label}</Link></section>
    <section className="practice-recent" aria-labelledby="recent-practice-title">
      <div className="practice-section-head"><div><span className="growth-eyebrow">Your private workspace</span><h2 id="recent-practice-title">Recent practice</h2></div>{activities.length > 3 && <button className="practice-text-button" type="button" onClick={() => setShowAll((current) => !current)}>{showAll ? 'Show recent only' : 'View all practice'}</button>}</div>
      {activities.length ? <div className="practice-recent-list">{recent.map((activity) => <article className="practice-recent-card" key={`${activity.kind}-${activity.id}`}><div><span className={`practice-status practice-status-${activity.stage.toLowerCase().replaceAll(' ', '-')}`}>{activity.stage}</span><p>{activity.kind === 'mock' ? 'Mock interview' : 'Focused question'} · {activity.meta}</p><h3>{activity.title}</h3><p>Updated {activity.updatedAt.slice(0, 10)}</p></div><div className="practice-recent-actions"><Link className="btn btn-secondary" href={activity.href}>{activity.actionLabel}</Link><details className="practice-more"><summary aria-label="More actions">•••</summary>{activity.kind === 'mock' ? <button className="practice-danger" type="button" onClick={() => void removeMock(activity.id, activity.version)}>Delete interview</button> : <button className="practice-danger" type="button" onClick={() => void remove(activity.id)}>Delete practice</button>}</details></div></article>)}</div> : <section className="practice-state practice-empty" role="status" aria-labelledby="practice-empty-title"><h2 id="practice-empty-title">No saved practices yet</h2><p>Choose one reviewed question, draft your answer, and use the STAR self-check to spot missing context, action, or results.</p><p>You can save a private reflection and continue later. Use <strong>Practice one question</strong> above to begin.</p></section>}
    </section>
    <section className="practice-guides" aria-labelledby="practice-guides-title"><div className="practice-section-head"><div><span className="growth-eyebrow">Prepare before you answer</span><h2 id="practice-guides-title">Interview preparation guides</h2></div><Link href="/interview-prep">Browse all guides</Link></div><div className="practice-guide-grid">
      <Link href="/interview-prep?type=self-check"><strong>Build a STAR answer</strong><span>Check that your example includes context, action, and a clear result.</span></Link>
      <Link href="/interview-prep?type=behavioral"><strong>Behavioral questions</strong><span>Choose evidence from your real experience before you start writing.</span></Link>
      <Link href="/interview-prep?type=situational"><strong>Situational questions</strong><span>Explain how you would reason through a realistic workplace scenario.</span></Link>
      <Link href="/interview-prep?type=role-specific"><strong>Role-specific preparation</strong><span>Focus your examples on the work and responsibilities of your target role.</span></Link>
    </div></section>
  </main>;
}

export function NewPractice({ initialItem = '', initialVersion = 1, initialTarget = '' }: { initialItem?: string; initialVersion?: number; initialTarget?: string }) {
  const [questions, setQuestions] = useState<PracticeQuestion[] | null>(null);
  const [catalogItemId, setCatalogItemId] = useState(initialItem);
  const [targets, setTargets] = useState<PracticeTarget[] | null>(null);
  const [targetId, setTargetId] = useState('');
  const [manualRole, setManualRole] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => {
    void api<{ targets: PracticeTarget[]; questions: PracticeQuestion[] }>('/v1/interview-practices?include=setup').then((value) => {
      setTargets(value.targets);
      setQuestions(value.questions);
      setTargetId(value.targets.some((target) => target.targetId === initialTarget) ? initialTarget : value.targets[0]?.targetId || '');
      const initial = value.questions.find((question) => question.id === initialItem && question.version === initialVersion);
      setCatalogItemId(initial?.id || value.questions[0]?.id || '');
    }).catch(setError);
  }, [initialItem, initialTarget, initialVersion]);
  const selectedQuestion = questions?.find((question) => question.id === catalogItemId) || null;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedQuestion || (!targetId && !manualRole.trim())) return;
    setSaving(true); setError(null);
    try {
      const value = await api<{ practice: Practice }>('/v1/interview-practices', { method: 'POST', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ targetId: targetId || null, manualRole: targetId ? null : manualRole.trim(), catalogItemId: selectedQuestion.id, catalogItemVersion: selectedQuestion.version }) });
      location.assign(`/workspace/interview-practice/${value.practice.id}`);
    } catch (caught) { setError(caught as ApiError); setSaving(false); }
  }
  if (error && ['AUTH_REQUIRED', 'FEATURE_NOT_INCLUDED', 'ACTIVE_PLAN_REQUIRED'].includes(error.code || '')) return <main id="main" className="practice-shell"><ErrorState error={error} returnTo={'/workspace/interview-practice/new' + (initialItem || initialTarget ? '?' + new URLSearchParams({
    ...(initialItem ? {item:initialItem,version:String(initialVersion)} : {}), ...(initialTarget ? {target:initialTarget} : {})
  }) : '')} /></main>;
  return <main id="main" className="practice-shell"><Link className="growth-back" href="/workspace/interview-practice">← Interview practice</Link><section className="practice-panel"><span className="growth-eyebrow">Focused practice</span><h1>Choose a real interview question.</h1><p>Select a reviewed question and give it a role context. A saved career or job is optional because you can always enter a role here.</p>{error && <p role="alert">{journeyErrorMessage(error, 'Question practice could not be created.')}</p>}<form className="practice-form" onSubmit={submit}>
    <label>Interview question<select required disabled={!questions?.length} value={catalogItemId} onChange={(event) => setCatalogItemId(event.target.value)}><option value="">{questions === null ? 'Loading reviewed questions…' : 'Choose a reviewed question'}</option>{questions?.map((question) => <option key={`${question.id}:${question.version}`} value={question.id}>{question.title} — {question.interviewType.replace('-', ' ').replace(/^./, (value) => value.toUpperCase())}</option>)}</select></label>
    <label>Saved career or job (optional)<select value={targetId} onChange={(event) => { setTargetId(event.target.value); if (event.target.value) setManualRole(''); }}><option value="">Enter a role instead</option>{targets?.map((target) => <option key={target.targetId} value={target.targetId}>{target.roleTitle}{target.companyName ? ` at ${target.companyName}` : ''} — {target.targetType === 'job' ? 'saved JD' : 'career direction'}</option>)}</select></label>
    <label>Or enter a role<input maxLength={160} value={manualRole} disabled={Boolean(targetId)} placeholder="e.g. Product Manager" onChange={(event) => setManualRole(event.target.value)} /></label>
    {targets?.length === 0 && <p role="status">No saved career or job yet. Enter a role above to start now.</p>}
    <div className="practice-actions"><button className="btn btn-primary" disabled={saving || !selectedQuestion || (!targetId && !manualRole.trim())}>{saving ? 'Starting…' : 'Start question practice'}</button><Link className="btn btn-secondary" href="/workspace/mock-interviews/new">Run a mock interview instead</Link></div>
  </form></section></main>;
}

export function PracticeEditor({ practiceId }: { practiceId: string }) {
  const [practice, setPractice] = useState<Practice | null>(null);
  const [versions, setVersions] = useState<Array<{ version: number; createdAt: string }>>([]);
  const [actions, setActions] = useState<Action[]>([]);
  const [answer, setAnswer] = useState('');
  const [reflection, setReflection] = useState('');
  const [selectedAction, setSelectedAction] = useState('');
  const [label, setLabel] = useState('Practice interview answer');
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState('Saved');
  const [dialog, setDialog] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(async () => {
    try { const value = await api<{ practice: Practice; versions: Array<{ version: number; createdAt: string }> }>(`/v1/interview-practices/${encodeURIComponent(practiceId)}`); setPractice(value.practice); setAnswer(value.practice.answer); setReflection(value.practice.reflection); setVersions(value.versions); }
    catch (caught) { setError(caught as ApiError); }
  }, [practiceId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!dialog) return; void api<{ actions: Action[] }>('/v1/journey-task-links?include=actions').then((value) => { setActions(value.actions); setSelectedAction(value.actions[0]?.id || ''); }).catch(setError); }, [dialog]);
  const checks = useMemo(() => ({ situation: /situation|context|when|while/i.test(answer), task: /task|goal|responsib/i.test(answer), action: /action|I (?:led|built|created|changed|worked)/i.test(answer), result: /result|outcome|improv|reduc|increas|%/i.test(answer) }), [answer]);
  async function save(newVersion = false) {
    if (!practice) return; setSaving(true); setSaveState('Saving…'); setError(null);
    try {
      if (newVersion) await api(`/v1/interview-practices/${encodeURIComponent(practiceId)}/versions`, { method: 'POST', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ answer, reflection }) });
      else await api(`/v1/interview-practices/${encodeURIComponent(practiceId)}`, { method: 'PATCH', headers: { 'Idempotency-Key': key(), 'If-Match': String(practice.version) }, body: JSON.stringify({ answer, reflection }) });
      await load(); setSaveState('Saved');
    } catch (caught) { setError(caught as ApiError); setSaveState('Not saved'); } finally { setSaving(false); }
  }
  async function addLink() {
    const action = actions.find((item) => item.id === selectedAction); if (!practice || !action) return;
    await api('/v1/journey-task-links', { method: 'POST', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ sourceType: 'private_interview_practice', sourceId: practice.id, growthPlanId: action.planId, growthActionId: action.id, label }) });
    setDialog(false); setSaveState('Linked to action plan');
  }
  if (error && !practice) return <main id="main" className="practice-shell"><ErrorState error={error} returnTo={`/workspace/interview-practice/${practiceId}`} /></main>;
  if (!practice) return <main id="main" className="practice-shell"><p role="status">Loading private practice…</p></main>;
  return <main id="main" className="practice-shell"><header className="practice-editor-header"><div><Link className="growth-back" href="/workspace/interview-practice">← My practices</Link><span className="growth-eyebrow">Private question practice</span><h1>Build one structured answer.</h1><p>{practice.questionType ? practice.questionType.replace('-', ' ').replace(/^./, (value) => value.toUpperCase()) : 'Interview question'}{practice.targetRoleTitle ? ` · ${practice.targetRoleTitle}` : ''}</p></div><strong className="practice-save-state practice-save-state-sticky" role="status">{saveState}</strong></header>{error && <p className="growth-inline-error" role="alert">{error.message}</p>}<section className="practice-editor"><div className="practice-writing"><section className="practice-question" aria-labelledby="practice-question-title"><span className="growth-eyebrow">Interview question</span><h2 id="practice-question-title">{practice.questionTitle || 'This question is no longer available.'}</h2></section><label>Your answer <span>{answer.length}/6000</span><textarea maxLength={6000} value={answer} onChange={(event) => { setAnswer(event.target.value); setSaveState('Unsaved changes'); }} /></label><label>Private reflection <span>{reflection.length}/1000</span><textarea maxLength={1000} value={reflection} onChange={(event) => { setReflection(event.target.value); setSaveState('Unsaved changes'); }} /></label><div className="practice-actions"><button className="btn btn-primary" disabled={saving} onClick={() => void save(false)}>Save</button><button className="btn btn-secondary" disabled={saving} onClick={() => void save(true)}>Save as new version</button><button className="btn btn-secondary" onClick={() => setDialog(true)}>Add to my action plan</button></div></div><aside className="practice-checks"><h2>STAR self-check</h2>{Object.entries(checks).map(([name, present]) => <p key={name}><span aria-hidden="true">{present ? '✓' : '○'}</span> {name}</p>)}<h2>Version history</h2><ol>{versions.map((item) => <li key={item.version}>Version {item.version} · {item.createdAt.slice(0, 10)}</li>)}</ol></aside></section>{dialog && <div className="growth-dialog-backdrop"><section className="growth-dialog" role="dialog" aria-modal="true" aria-labelledby="link-title"><button autoFocus className="growth-dialog-close" aria-label="Close action link dialog" onClick={() => setDialog(false)}>×</button><h2 id="link-title">Add to my action plan</h2>{actions.length ? <><label>Existing action<select value={selectedAction} onChange={(event) => setSelectedAction(event.target.value)}>{actions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label>Short label<input maxLength={120} value={label} onChange={(event) => setLabel(event.target.value)} /></label><button className="btn btn-primary" disabled={!selectedAction || !label.trim()} onClick={() => void addLink()}>Add link</button></> : <p>No eligible Growth actions are available.</p>}</section></div>}</main>;
}

export function ActionLinks() {
  const [links, setLinks] = useState<TaskLink[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(() => api<{ links: TaskLink[] }>('/v1/journey-task-links').then((value) => setLinks(value.links)).catch(setError), []);
  useEffect(() => { void load(); }, [load]);
  async function remove(id: string) { await api(`/v1/journey-task-links/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Idempotency-Key': key() }, body: '{}' }); await load(); }
  if (error && !links) return <main id="main" className="practice-shell"><ErrorState error={error} returnTo="/workspace/action-links" /></main>;
  if (!links) return <main id="main" className="practice-shell"><p role="status">Loading action links…</p></main>;
  return <main id="main" className="practice-shell"><header className="practice-hero"><div><span className="growth-eyebrow">Private workspace</span><h1>Action links</h1><p>References between your private practices and existing Growth actions. Links never copy private answer text.</p></div><Link className="btn btn-secondary" href="/workspace/interview-practice">Interview practice</Link></header>{links.length ? <section className="practice-grid">{links.map((link) => <article className="practice-card" key={link.id}><span>{link.catalogItemId}</span><h2>{link.actionTitle}</h2><p>{link.label}</p><div><Link className="btn btn-secondary" href={`/workspace/interview-practice/${link.sourceId}`}>Open practice</Link><button className="practice-danger" onClick={() => void remove(link.id)}>Remove link</button></div></article>)}</section> : <section className="practice-state"><h2>No action links yet.</h2><p>Add a private practice to one of your existing Growth actions.</p></section>}</main>;
}
