'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { journeyErrorMessage } from '@/lib/journey-error-copy';

type ApiError = Error & { code?: string; status?: number };
type Practice = { id: string; catalogItemId: string; catalogItemVersion: number; targetId: string | null; status: string; version: number; answer: string; reflection: string; createdAt: string; updatedAt: string };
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
  if (error.code === 'AUTH_REQUIRED') return <section className="practice-state" role="alert"><h1>Sign in to practice privately.</h1><p>Your answers and reflections stay in your account and are never published.</p><Link className="btn btn-primary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(returnTo)}`}>Sign in with Google</Link></section>;
  if (error.code === 'FEATURE_NOT_INCLUDED') return <section className="practice-state" role="alert"><h1>Resume Direction Pack required</h1><p>Resume Direction Pack is required for private interview practice.</p><Link className="btn btn-primary" href="/pricing">View Resume Direction Pack</Link></section>;
  if (error.code === 'ACTIVE_PLAN_REQUIRED') return <section className="practice-state" role="alert"><h1>Start your included Career Growth plan</h1><p>Your Resume Direction Pack is already available. Start or resume its included 90-day Career Growth plan—do not purchase it again.</p><Link className="btn btn-primary" href="/growth">Open Career Growth</Link></section>;
  return <section className="practice-state" role="alert"><h1>Private practice is unavailable.</h1><p>{journeyErrorMessage(error, 'Private practice could not be loaded.')}</p><Link className="btn btn-secondary" href="/interview-prep">Browse interview preparation</Link></section>;
}

export function PracticeList() {
  const [items, setItems] = useState<Practice[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(() => api<{ practices: Practice[] }>('/v1/interview-practices').then((value) => setItems(value.practices)).catch(setError), []);
  useEffect(() => { void load(); }, [load]);
  async function remove(id: string) {
    if (!confirm('Delete this private practice and its action links?')) return;
    await api(`/v1/interview-practices/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Idempotency-Key': key() }, body: '{}' });
    setItems((current) => current?.filter((item) => item.id !== id) || []);
  }
  if (error && !items) return <main id="main" className="practice-shell"><ErrorState error={error} returnTo="/workspace/interview-practice" /></main>;
  if (!items) return <main id="main" className="practice-shell"><p role="status">Loading private practices…</p></main>;
  return <main id="main" className="practice-shell"><header className="practice-hero"><div><span className="growth-eyebrow">Private workspace</span><h1>Interview practice</h1><p>Write one answer at a time, check its structure, and keep versions private.</p></div><Link className="btn btn-primary" href="/workspace/interview-practice/new">New practice</Link></header><nav className="practice-nav"><Link href="/workspace/action-links">Action links</Link><Link href="/interview-prep">Public question catalog</Link></nav>{items.length ? <section className="practice-grid">{items.map((item) => <article className="practice-card" key={item.id}><span>Version {item.version}</span><h2>{item.catalogItemId.replaceAll('_', ' ')}</h2><p>Updated {item.updatedAt.slice(0, 10)}</p><div><Link className="btn btn-secondary" href={`/workspace/interview-practice/${item.id}`}>Continue</Link><button className="practice-danger" onClick={() => void remove(item.id)}>Delete</button></div></article>)}</section> : <section className="practice-state"><h2>No private practices yet.</h2><p>Choose a reviewed public interview item to start. Nothing is shared publicly.</p><Link className="btn btn-primary" href="/interview-prep">Choose a public question</Link></section>}</main>;
}

export function NewPractice({ initialItem = '', initialVersion = 1, initialTarget = '' }: { initialItem?: string; initialVersion?: number; initialTarget?: string }) {
  const [catalogItemId, setCatalogItemId] = useState(initialItem);
  const [catalogItemVersion, setCatalogItemVersion] = useState(initialVersion);
  const [targets, setTargets] = useState<PracticeTarget[] | null>(null);
  const [targetId, setTargetId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => {
    void api<{ targets: PracticeTarget[] }>('/v1/interview-practices?include=targets').then((value) => {
      setTargets(value.targets);
      setTargetId((current) => current || (value.targets.some((target) => target.targetId === initialTarget) ? initialTarget : value.targets[0]?.targetId) || '');
    }).catch(setError);
  }, [initialTarget]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!targetId) return;
    setSaving(true); setError(null);
    try {
      const value = await api<{ practice: Practice }>('/v1/interview-practices', { method: 'POST', headers: { 'Idempotency-Key': key() }, body: JSON.stringify({ targetId, catalogItemId, catalogItemVersion }) });
      location.assign(`/workspace/interview-practice/${value.practice.id}`);
    } catch (caught) { setError(caught as ApiError); setSaving(false); }
  }
  if (error && ['AUTH_REQUIRED', 'FEATURE_NOT_INCLUDED', 'ACTIVE_PLAN_REQUIRED'].includes(error.code || '')) return <main id="main" className="practice-shell"><ErrorState error={error} returnTo={`/workspace/interview-practice/new?item=${encodeURIComponent(catalogItemId)}&version=${catalogItemVersion}`} /></main>;
  return <main id="main" className="practice-shell"><Link className="growth-back" href="/workspace/interview-practice">← My practices</Link><section className="practice-panel"><span className="growth-eyebrow">New private practice</span><h1>Choose one reviewed item.</h1><p>Reuse one of your private target careers or saved job descriptions. Only its reference and the public catalog item reference are attached; JD text and public item text are not copied into the practice.</p>{error && <p role="alert">{journeyErrorMessage(error, 'Private practice could not be created.')}</p>}<form className="practice-form" onSubmit={submit}><label>Target career or job description<select required disabled={!targets?.length} value={targetId} onChange={(event) => setTargetId(event.target.value)}><option value="">{targets === null ? 'Loading your targets…' : 'Choose a saved target'}</option>{targets?.map((target) => <option key={target.targetId} value={target.targetId}>{target.roleTitle}{target.companyName ? ` at ${target.companyName}` : ''} — {target.targetType === 'job' ? 'saved JD' : 'career target'}</option>)}</select></label>{targets?.length === 0 && <p role="status">No saved target is available yet. Choose a career direction before creating a private practice.</p>}<label>Public catalog item ID<input required maxLength={160} value={catalogItemId} onChange={(event) => setCatalogItemId(event.target.value)} /></label><label>Catalog version<input required min={1} type="number" value={catalogItemVersion} onChange={(event) => setCatalogItemVersion(Number(event.target.value))} /></label><div className="practice-actions"><button className="btn btn-primary" disabled={saving || !targetId}>{saving ? 'Creating…' : 'Create private practice'}</button><Link className="btn btn-secondary" prefetch={false} href="/interview-prep">Choose from catalog</Link></div></form></section></main>;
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
  return <main id="main" className="practice-shell"><header className="practice-editor-header"><div><Link className="growth-back" href="/workspace/interview-practice">← My practices</Link><span className="growth-eyebrow">Private · {practice.catalogItemId}</span><h1>Build one structured answer.</h1></div><strong className="practice-save-state practice-save-state-sticky" role="status">{saveState}</strong></header>{error && <p className="growth-inline-error" role="alert">{error.message}</p>}<section className="practice-editor"><div className="practice-writing"><label>Your answer <span>{answer.length}/6000</span><textarea maxLength={6000} value={answer} onChange={(event) => { setAnswer(event.target.value); setSaveState('Unsaved changes'); }} /></label><label>Private reflection <span>{reflection.length}/1000</span><textarea maxLength={1000} value={reflection} onChange={(event) => { setReflection(event.target.value); setSaveState('Unsaved changes'); }} /></label><div className="practice-actions"><button className="btn btn-primary" disabled={saving} onClick={() => void save(false)}>Save</button><button className="btn btn-secondary" disabled={saving} onClick={() => void save(true)}>Save as new version</button><button className="btn btn-secondary" onClick={() => setDialog(true)}>Add to my action plan</button></div></div><aside className="practice-checks"><h2>STAR self-check</h2>{Object.entries(checks).map(([name, present]) => <p key={name}><span aria-hidden="true">{present ? '✓' : '○'}</span> {name}</p>)}<h2>Version history</h2><ol>{versions.map((item) => <li key={item.version}>Version {item.version} · {item.createdAt.slice(0, 10)}</li>)}</ol></aside></section>{dialog && <div className="growth-dialog-backdrop"><section className="growth-dialog" role="dialog" aria-modal="true" aria-labelledby="link-title"><button autoFocus className="growth-dialog-close" aria-label="Close action link dialog" onClick={() => setDialog(false)}>×</button><h2 id="link-title">Add to my action plan</h2>{actions.length ? <><label>Existing action<select value={selectedAction} onChange={(event) => setSelectedAction(event.target.value)}>{actions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label>Short label<input maxLength={120} value={label} onChange={(event) => setLabel(event.target.value)} /></label><button className="btn btn-primary" disabled={!selectedAction || !label.trim()} onClick={() => void addLink()}>Add link</button></> : <p>No eligible Growth actions are available.</p>}</section></div>}</main>;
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
