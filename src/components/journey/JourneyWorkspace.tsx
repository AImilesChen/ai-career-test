'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

type Json = Record<string, unknown>;
type Module = 'practice' | 'resume';
type View = 'list' | 'new' | 'detail';

const config = {
  practice: { title: 'Private interview practice', noun: 'practice', list: '/v1/interview-practices', home: '/workspace/interview-practice', create: '/workspace/interview-practice/new' },
  resume: { title: 'Resume builder', noun: 'resume project', list: '/v1/resume-projects', home: '/workspace/resumes', create: '/workspace/resumes/new' },
} as const;

function idempotencyKey(scope: string) {
  return `${scope}-${Date.now()}-${crypto.randomUUID()}`;
}

async function mutation(url: string, method: string, body: Json) {
  const session = await fetch('/v1/auth/session', { cache: 'no-store' }).then((response) => response.json()) as { csrfToken?: string; user?: unknown };
  if (!session.user) throw new Error('AUTH_REQUIRED');
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey(method.toLowerCase()), 'x-csrf-token': session.csrfToken || '' },
    body: JSON.stringify(body),
  });
  const value = await response.json().catch(() => ({})) as Json;
  if (!response.ok) throw new Error(String((value.error as Json | undefined)?.code || `REQUEST_${response.status}`));
  return value;
}

function StatePanel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="journey-workspace-state" role="status"><h2>{title}</h2>{children}</section>;
}

export function JourneyWorkspace({ module, view, resourceId }: { module: Module; view: View; resourceId?: string }) {
  const details = config[module];
  const [data, setData] = useState<Json | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(view !== 'new');
  const endpoint = resourceId ? `${details.list}/${encodeURIComponent(resourceId)}` : details.list;

  const load = useCallback(async () => {
    if (view === 'new') return;
    setBusy(true); setError('');
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      const value = await response.json().catch(() => ({})) as Json;
      if (!response.ok) throw new Error(String((value.error as Json | undefined)?.code || `REQUEST_${response.status}`));
      setData(value);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'REQUEST_FAILED'); }
    finally { setBusy(false); }
  }, [endpoint, view]);

  useEffect(() => { void load(); }, [load]);

  return <main className="shell journey-workspace" data-module={module}>
    <header className="journey-workspace-head">
      <div><p className="eyebrow">Career Journey · Private workspace</p><h1>{details.title}</h1><p>Your work stays private. Saving here never sends an application, email, message, or call.</p></div>
      <nav aria-label={`${details.title} navigation`}><Link href={details.home}>All {details.noun}s</Link><Link className="button primary" href={details.create}>Start new</Link></nav>
    </header>
    {busy ? <StatePanel title="Loading your private workspace"><p>Please wait. Private responses are never cached.</p></StatePanel> : null}
    {error ? <StatePanel title="This workspace is unavailable"><p>{error === 'AUTH_REQUIRED' || error === 'REQUEST_401' ? 'Sign in with Google to continue.' : 'Retry without losing work stored in your browser.'}</p><div className="journey-actions"><a className="button primary" href={`/v1/auth/google/start?returnTo=${encodeURIComponent(location.pathname + location.search)}`}>Sign in with Google</a><button className="button" onClick={() => void load()}>Retry</button></div></StatePanel> : null}
    {!busy && !error && view === 'list' ? <JourneyList module={module} data={data || {}} /> : null}
    {!busy && !error && view === 'new' ? <JourneyNew module={module} /> : null}
    {!busy && !error && view === 'detail' && resourceId ? <JourneyDetail module={module} id={resourceId} data={data || {}} reload={load} /> : null}
  </main>;
}

function JourneyList({ module, data }: { module: Module; data: Json }) {
  const rows = (data[module === 'practice' ? 'practices' : 'projects'] as Json[] | undefined) || [];
  const details = config[module];
  if (!rows.length) return <StatePanel title={`No ${details.noun}s yet`}><p>Start with one focused target. You can delete it later; deletion revokes private downloads.</p><Link className="button primary" href={details.create}>Start new</Link></StatePanel>;
  return <section className="journey-workspace-grid" aria-label={details.title}>{rows.map((row) => <article className="journey-workspace-card" key={String(row.id)}>
    <p className="eyebrow">{String(row.status || 'draft')} · version {String(row.version || 1)}</p>
    <h2>{String(row.item_title || row.title || 'Untitled')}</h2>
    <p>Last saved {String(row.updated_at || 'recently')}</p>
    <Link className="button" href={`${details.home}/${encodeURIComponent(String(row.id))}`}>Open</Link>
  </article>)}</section>;
}

function JourneyNew({ module }: { module: Module }) {
  const [title, setTitle] = useState('');
  const [itemId, setItemId] = useState(() => typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('item') || '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const body = module === 'practice' ? { itemId } : { title, evidence: [] };
      const value = await mutation(config[module].list, 'POST', body);
      const record = value[module === 'practice' ? 'practice' : 'project'] as Json;
      location.assign(`${config[module].home}/${encodeURIComponent(String(record.id))}`);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'REQUEST_FAILED'); setBusy(false); }
  }
  return <form className="journey-editor" onSubmit={submit}>
    <h2>{module === 'practice' ? 'Start from a reviewed interview prompt' : 'Create a resume project from scratch'}</h2>
    <p>{module === 'practice' ? 'Paste the reviewed prompt ID selected from the public library. Your answer remains private.' : 'You can add only facts you confirm. Existing workspace facts are copied only after item-by-item confirmation; no new upload is requested.'}</p>
    {module === 'practice' ? <label>Reviewed prompt ID<input required maxLength={120} value={itemId} onChange={(event) => setItemId(event.target.value)} /></label> : <label>Project title<input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Product manager resume" /></label>}
    {message ? <p className="journey-inline-error" role="alert">{message}</p> : null}
    <button className="button primary" disabled={busy}>{busy ? 'Creating…' : 'Create private workspace'}</button>
  </form>;
}

function JourneyDetail({ module, id, data, reload }: { module: Module; id: string; data: Json; reload: () => Promise<void> }) {
  return module === 'practice'
    ? <PracticeEditor id={id} data={(data.practice as Json | undefined) || {}} reload={reload} />
    : <ResumeEditor id={id} data={data} reload={reload} />;
}

function PracticeEditor({ id, data, reload }: { id: string; data: Json; reload: () => Promise<void> }) {
  const [answer, setAnswer] = useState(String(data.answer_text || ''));
  const [reflection, setReflection] = useState(String(data.reflection_text || ''));
  const [message, setMessage] = useState('');
  async function save() {
    setMessage('Saving…');
    try { await mutation(`/v1/interview-practices/${encodeURIComponent(id)}`, 'PATCH', { answer, reflection, version: Number(data.version || 1) }); setMessage('Saved as a private version.'); await reload(); }
    catch (reason) { setMessage(reason instanceof Error ? reason.message : 'REQUEST_FAILED'); }
  }
  async function remove() {
    if (!confirm('Delete this private practice? It cannot be downloaded after deletion.')) return;
    try { await mutation(`/v1/interview-practices/${encodeURIComponent(id)}`, 'DELETE', { version: Number(data.version || 1) }); location.assign('/workspace/interview-practice'); }
    catch (reason) { setMessage(reason instanceof Error ? reason.message : 'REQUEST_FAILED'); }
  }
  return <section className="journey-editor">
    <p className="eyebrow">Saved version {String(data.saved_version || 0)} · resource version {String(data.version || 1)}</p>
    <h2>{String((data.item as Json | undefined)?.title || 'Interview practice')}</h2>
    <label>Your answer<textarea maxLength={6000} rows={12} value={answer} onChange={(event) => setAnswer(event.target.value)} /></label>
    <label>Private reflection<textarea maxLength={1000} rows={5} value={reflection} onChange={(event) => setReflection(event.target.value)} /></label>
    <p className="journey-privacy-note">Answer and reflection正文 are excluded from analytics, error logs, public pages, and unapproved model payloads.</p>
    <div className="journey-actions"><button className="button primary" onClick={() => void save()}>Save version</button><button className="button danger" onClick={() => void remove()}>Delete</button></div>
    {message ? <p role="status">{message}</p> : null}
  </section>;
}

function ResumeEditor({ id, data, reload }: { id: string; data: Json; reload: () => Promise<void> }) {
  const project = (data.project as Json | undefined) || {};
  const evidence = (data.evidence as Json[] | undefined) || [];
  const sections = (data.sections as Json[] | undefined) || [];
  const suggestions = (data.suggestions as Json[] | undefined) || [];
  const [fact, setFact] = useState(''); const [section, setSection] = useState(''); const [message, setMessage] = useState('');
  const confirmedIds = useMemo(() => evidence.filter((item) => Number(item.confirmed) === 1).map((item) => String(item.id)), [evidence]);
  async function call(path: string, body: Json) { setMessage('Saving…'); try { await mutation(path, 'POST', body); setMessage('Saved.'); await reload(); } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'REQUEST_FAILED'); } }
  async function remove() { if (!confirm('Delete this resume project and revoke its exports?')) return; try { await mutation(`/v1/resume-projects/${encodeURIComponent(id)}`, 'DELETE', { version: Number(project.version || 1) }); location.assign('/workspace/resumes'); } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'REQUEST_FAILED'); } }
  return <div className="journey-editor-stack">
    <section className="journey-editor"><p className="eyebrow">Draft · version {String(project.version || 1)}</p><h2>{String(project.title || 'Resume project')}</h2><p>Build from confirmed evidence. This does not change your existing Resume Pack tailoring, re-scan, or export ledger.</p></section>
    <section className="journey-editor"><h2>1. Confirm evidence</h2><label>Fact you can verify<textarea maxLength={4000} rows={4} value={fact} onChange={(event) => setFact(event.target.value)} /></label><button className="button" disabled={!fact.trim()} onClick={() => void call(`/v1/resume-projects/${encodeURIComponent(id)}/evidence`, { factText: fact, evidenceType: 'achievement', confirmed: true })}>Confirm and add fact</button><ul>{evidence.map((item) => <li key={String(item.id)}>{String(item.fact_text)} <small>{String(item.source_type)}</small></li>)}</ul></section>
    <section className="journey-editor"><h2>2. Draft sections</h2><label>Summary content<textarea maxLength={30000} rows={7} value={section} onChange={(event) => setSection(event.target.value)} /></label><button className="button" disabled={!section.trim()} onClick={() => void call(`/v1/resume-projects/${encodeURIComponent(id)}/sections`, { sectionType: 'summary', content: { text: section }, position: sections.length, sectionId: '' })}>Save section</button><p>{sections.length} section(s) saved.</p></section>
    <section className="journey-editor"><h2>3. Evidence-linked suggestion</h2><p>Suggestions cannot be accepted without evidence lineage.</p><button className="button" disabled={!confirmedIds.length} onClick={() => void call(`/v1/resume-projects/${encodeURIComponent(id)}/suggestions`, { evidenceIds: confirmedIds })}>Create deterministic suggestion</button><ul>{suggestions.map((item) => <li key={String(item.id)}>{String(item.suggestion_text)} · {String(item.decision)}</li>)}</ul></section>
    <section className="journey-editor"><h2>4. Version and export</h2><p>Create an immutable version before requesting a private PDF. Signed handles expire after 15 minutes; objects are cleaned after 7 days.</p><button className="button primary" onClick={() => void call(`/v1/resume-projects/${encodeURIComponent(id)}/versions`, { projectVersion: Number(project.version || 1) })}>Create version</button><button className="button danger" onClick={() => void remove()}>Delete project</button>{message ? <p role="status">{message}</p> : null}</section>
  </div>;
}
