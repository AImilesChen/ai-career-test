'use client';
import { rememberTool } from './ResumeAfterActivation';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { journeyErrorMessage } from '@/lib/journey-error-copy';
import { normalizeResumeTemplate, RESUME_TEMPLATE_OPTIONS, type ResumeTemplate } from '@/lib/resume-templates';
import { SafeStructuredText } from '@/components/SafeStructuredText';

type ApiError = Error & { code?: string; status?: number };
type Project = {
  id: string;
  title: string;
  targetRole?: string | null;
  template: ResumeTemplate;
  status: string;
  version: number;
  createdAt?: string;
  updatedAt: string;
  deleteAt?: string;
  readiness?: { readyCount: number; total: number; next: string };
  pdfStatus?: 'not_generated' | 'ready_to_generate' | 'pdf_ready' | 'needs_update';
};
type Candidate = { id: string; factText: string; confirmedAt?: string };
type Target = { targetId: string; targetType: 'career' | 'job'; roleTitle: string; companyName?: string | null };
type Evidence = { id: string; evidenceType: string; factText: string; sourceType: string; userAsserted: boolean; confirmed: boolean; version?: number; etag?: string };
type Section = { id: string; sectionType: string; evidenceIds: string[]; position: number };

type WritableEvidence = Pick<Evidence, 'id' | 'evidenceType' | 'factText' | 'sourceType' | 'userAsserted' | 'confirmed'>;
type ResumeDraftPayload = { evidence: WritableEvidence[]; sections: Section[]; template: ResumeTemplate };

const COVER_LETTER_RETURN = '/workspace/cover-letters/new';
function coverLetterReturn(searchParams: Pick<URLSearchParams, 'get'> | null): string {
  return searchParams?.get('returnTo') === COVER_LETTER_RETURN ? COVER_LETTER_RETURN : '';
}

export function normalizeTemplate(value: string | null): ResumeTemplate {
  return normalizeResumeTemplate(value);
}

export function templateAfterProjectReload(persisted: string | null, current: ResumeTemplate, hasUnsavedSelection: boolean): ResumeTemplate {
  return hasUnsavedSelection ? current : normalizeTemplate(persisted);
}

export function serializeResumeDraft(evidence: Evidence[], projectId: string, template: ResumeTemplate = 'modern'): ResumeDraftPayload {
  const complete = evidence.filter((item) => item.factText.trim()).map((item) => ({
    id: item.id,
    evidenceType: item.evidenceType,
    factText: item.factText,
    sourceType: item.sourceType,
    userAsserted: item.userAsserted,
    confirmed: item.confirmed,
  }));
  const sections = Array.from(new Set(complete.map((item) => item.evidenceType))).map((type, position) => ({
    id: `resume_section_${type}_${projectId}`,
    sectionType: type,
    evidenceIds: complete.filter((item) => item.evidenceType === type).map((item) => item.id),
    position,
  }));
  return { evidence: complete, sections, template };
}

export function markResumeEvidenceDirty(item: Evidence, factText: string): Evidence {
  return {
    id: item.id,
    evidenceType: item.evidenceType,
    factText,
    sourceType: item.sourceType,
    userAsserted: item.userAsserted,
    confirmed: false,
  };
}

const requestKey = () => crypto.randomUUID();
const idem = requestKey;
async function checkedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const options: RequestInit = { credentials: 'same-origin', ...init };
  let response = await fetch(input, options);
  if (response.status !== 403 || ['GET', 'HEAD', 'OPTIONS'].includes(String(init?.method || 'GET').toUpperCase())) return response;
  const error = await response.clone().json().catch(() => null) as { error?: { code?: string } } | null;
  if (error?.error?.code !== 'CSRF_REJECTED') return response;
  await fetch('/v1/auth/session', { credentials: 'same-origin', cache: 'no-store' });
  const headers = new Headers(init?.headers);
  headers.set('X-CSRF-Token', csrfToken());
  response = await fetch(input, { ...options, headers });
  return response;
}

function csrfToken(): string {
  const entry = document.cookie.split(';').map((item) => item.trim()).find((item) => item.startsWith('__aict_csrf='));
  return entry ? decodeURIComponent(entry.slice('__aict_csrf='.length)) : '';
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  const csrf = !['GET', 'HEAD', 'OPTIONS'].includes(method) ? csrfToken() : '';
  const response = await fetch(path, { credentials: 'same-origin', ...init, headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...init?.headers } });
  const payload = await response.json().catch(() => ({})) as { error?: { code?: string; message?: string }; etag?: string };
  if (!response.ok) throw Object.assign(new Error(payload.error?.message || 'Resume Builder request failed.'), { code: payload.error?.code, status: response.status });
  const etag = response.headers.get('etag');
  if (etag && payload && typeof payload === 'object') payload.etag = etag;
  return payload as T;
}
function ResumeError({ error, returnTo }: { error: ApiError; returnTo: string }) {
  if (error.code === 'AUTH_REQUIRED') return <section className="resume-state" role="alert"><h1>Sign in to use your private Resume Builder.</h1><p>Drafts, evidence, versions, and exports stay private to your account.</p><Link className="btn btn-primary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(returnTo)}`}>Sign in with Google</Link></section>;
  if (error.code === 'ACTIVE_PLAN_REQUIRED') return <section className="resume-state"><h1>Activate your included plan</h1><p>Start your plan to use this tool. No additional payment is required.</p><Link className="btn btn-primary" href="/growth" onClick={() => rememberTool(returnTo)}>Open Career Growth</Link></section>;
  if (error.code === 'FEATURE_NOT_INCLUDED') return <section className="resume-state"><h1>Check your access to saved projects</h1><Link className="btn btn-primary" href="/pricing">View plans</Link></section>;
  return <section className="resume-state" role="alert"><h1>Resume Builder is unavailable.</h1><p>{journeyErrorMessage(error, 'Resume Builder could not be loaded.')}</p><Link className="btn btn-secondary" href="/workspace">Back to workspace</Link></section>;
}

const WORKSPACE_TEMPLATE_NAMES: Partial<Record<ResumeTemplate, string>> = {
  modern: 'ATS Professional',
  'contemporary-clean': 'Modern',
  executive: 'Executive',
};

function workspaceTemplateName(template: ResumeTemplate): string {
  return WORKSPACE_TEMPLATE_NAMES[template] || RESUME_TEMPLATE_OPTIONS.find((item) => item.key === template)?.name || 'ATS Professional';
}

function workspaceDate(value?: string): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

function workspaceAction(project: Project): { label: string; status: string } {
  if (project.pdfStatus === 'pdf_ready') return { label: 'Preview and download', status: 'PDF ready' };
  if (project.pdfStatus === 'needs_update') return { label: 'Update generated resume', status: 'Needs update' };
  if (project.pdfStatus === 'ready_to_generate') return { label: 'Generate my resume', status: 'Ready to generate' };
  return { label: 'Continue editing', status: 'Not generated' };
}

export function ResumeProjectList() {
  const searchParams = useSearchParams();
  const returnTo = coverLetterReturn(searchParams);
  const returnQuery = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : '';
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<{ id: string; message: string } | null>(null);
  const [savingNameId, setSavingNameId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteErrorId, setDeleteErrorId] = useState<string | null>(null);
  const [deletedTitle, setDeletedTitle] = useState<string | null>(null);
  const deleteKeysRef = useRef(new Map<string, string>());
  const managementTriggersRef = useRef(new Map<string, HTMLButtonElement>());
  const renameInputRef = useRef<HTMLInputElement>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const cancelActionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { void api<{ projects: Project[] }>('/v1/resume-projects').then((value) => setProjects(value.projects)).catch(setError); }, []);
  useEffect(() => {
    if (!confirmingId) return;
    const action = cancelActionRef.current;
    action?.focus();
    const scrollTimer = window.setTimeout(() => action?.scrollIntoView?.({ block: 'center' }), 0);
    return () => window.clearTimeout(scrollTimer);
  }, [confirmingId]);
  useEffect(() => { if (renamingId) renameInputRef.current?.focus(); }, [renamingId]);

  function projectHref(project: Project): string {
    return `/workspace/resumes/${project.id}?template=${project.template}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`;
  }

  function openConfirmation(projectId: string) {
    setDeletedTitle(null);
    setDeleteErrorId(null);
    setMenuId(null);
    setConfirmingId(projectId);
  }

  function cancelConfirmation() {
    const projectId = confirmingId;
    setConfirmingId(null);
    setDeleteErrorId(null);
    if (projectId) setTimeout(() => managementTriggersRef.current.get(projectId)?.focus(), 0);
  }

  function startRename(project: Project) {
    setRenameValue(project.title);
    setRenameError(null);
    setMenuId(null);
    setRenamingId(project.id);
  }

  async function renameProject(project: Project) {
    const nextTitle = renameValue.trim();
    if (!nextTitle || nextTitle.length > 160 || savingNameId) {
      setRenameError({ id: project.id, message: 'Enter a name between 1 and 160 characters.' });
      return;
    }
    setSavingNameId(project.id);
    setRenameError(null);
    try {
      const result = await api<{ project: Partial<Project>; $etag?: string }>(`/v1/resume-projects/${encodeURIComponent(project.id)}`, {
        method: 'PATCH',
        headers: { 'Idempotency-Key': requestKey(), 'If-Match': `"${project.version}"` },
        body: JSON.stringify({ title: nextTitle }),
      });
      setProjects((current) => current?.map((item) => item.id === project.id ? { ...item, ...result.project, title: nextTitle, version: Number(result.project.version || item.version + 1) } : item) || []);
      setRenamingId(null);
    } catch (caught) {
      const failure = caught as ApiError;
      setRenameError({ id: project.id, message: failure.status === 409 ? 'This resume changed in another tab. Reload the page, then try again.' : 'The name could not be saved. Your current name is unchanged.' });
    } finally {
      setSavingNameId(null);
    }
  }

  function handleDeleteDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelConfirmation();
      return;
    }
    if (event.key !== 'Tab') return;
    const buttons = Array.from(deleteDialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);
    if (!buttons.length) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  async function deleteProject(project: Project) {
    if (deletingId) return;
    setDeletingId(project.id);
    setDeleteErrorId(null);
    const idempotencyKey = deleteKeysRef.current.get(project.id) || requestKey();
    deleteKeysRef.current.set(project.id, idempotencyKey);
    try {
      await api(`/v1/resume-projects/${encodeURIComponent(project.id)}`, {
        method: 'DELETE',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: '{}',
      });
      deleteKeysRef.current.delete(project.id);
      setProjects((current) => current?.filter((item) => item.id !== project.id) || []);
      setConfirmingId(null);
      setDeletedTitle(project.title);
    } catch {
      setDeleteErrorId(project.id);
    } finally {
      setDeletingId(null);
    }
  }

  function projectCard(project: Project, latest: boolean) {
    const readiness = project.readiness || { readyCount: 0, total: 4, next: 'Add your resume information' };
    const action = workspaceAction(project);
    return <article className={`resume-workspace-card${latest ? ' resume-workspace-card-latest' : ''}`} key={project.id} aria-label={`${latest ? 'Latest resume' : 'Resume'}: ${project.title}`}>
      <div className="resume-workspace-card-head"><div>{latest && <span className="resume-latest-label">Latest resume</span>}<h2>{project.title}</h2><p className="resume-target-role">{project.targetRole || 'Target role not added'}</p></div><button ref={(element) => { if (element) managementTriggersRef.current.set(project.id, element); else managementTriggersRef.current.delete(project.id); }} className="resume-manage-trigger" type="button" aria-label={`Manage ${project.title}`} aria-expanded={menuId === project.id} onClick={() => setMenuId((current) => current === project.id ? null : project.id)}>•••</button></div>
      {menuId === project.id && <div className="resume-manage-menu"><button type="button" onClick={() => startRename(project)}>Rename</button><Link href={projectHref(project)}>Open</Link><button className="resume-manage-delete" type="button" onClick={() => openConfirmation(project.id)}>Delete draft</button></div>}
      {renamingId === project.id && <form className="resume-rename-form" onSubmit={(event) => { event.preventDefault(); void renameProject(project); }} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); setRenamingId(null); setRenameError(null); managementTriggersRef.current.get(project.id)?.focus(); } }}><label>Resume name<input ref={renameInputRef} aria-label="Resume name" value={renameValue} maxLength={160} onChange={(event) => setRenameValue(event.target.value)} /></label>{renameError?.id === project.id && <p role="alert">{renameError.message}</p>}<div><button className="btn btn-secondary" type="button" disabled={savingNameId === project.id} onClick={() => { setRenamingId(null); setRenameError(null); managementTriggersRef.current.get(project.id)?.focus(); }}>Cancel</button><button className="btn btn-primary" type="submit" disabled={savingNameId === project.id}>{savingNameId === project.id ? 'Saving…' : 'Save name'}</button></div></form>}
      <dl className="resume-workspace-details"><div><dt>Progress</dt><dd>{readiness.readyCount} of {readiness.total} required steps ready</dd></div><div><dt>Template</dt><dd>{workspaceTemplateName(project.template)}</dd></div><div><dt>PDF</dt><dd>{action.status}</dd></div><div><dt>Last saved</dt><dd>{workspaceDate(project.updatedAt)}</dd></div></dl>
      <p className="resume-next-step"><strong>Next:</strong> {readiness.next}</p>
      {project.deleteAt && <p className="resume-expiry">Private draft expires {workspaceDate(project.deleteAt)}.</p>}
      <div className="resume-card-actions"><Link className={`btn ${latest ? 'btn-primary' : 'btn-secondary'}`} href={projectHref(project)}>{action.label}</Link></div>
      {confirmingId === project.id && <div className="resume-delete-backdrop"><div ref={deleteDialogRef} className="resume-delete-confirm" role="alertdialog" aria-modal="true" aria-labelledby={`resume-delete-title-${project.id}`} aria-describedby={`resume-delete-description-${project.id}`} onKeyDown={handleDeleteDialogKeyDown}>
        <strong id={`resume-delete-title-${project.id}`}>Delete “{project.title}”?</strong>
        <p>{project.targetRole || 'No target role'} · Last saved {workspaceDate(project.updatedAt)}</p>
        <p id={`resume-delete-description-${project.id}`}>This permanently removes this private draft, its saved versions, and access to exported PDFs. This action cannot be undone.</p>
        {deleteErrorId === project.id && <p className="resume-delete-error" role="alert">This resume could not be deleted. Your draft is still available.</p>}
        <div><button ref={cancelActionRef} className="btn btn-secondary" type="button" disabled={deletingId === project.id} onClick={cancelConfirmation}>Cancel</button><button className="btn resume-delete-danger" type="button" disabled={deletingId === project.id} onClick={() => void deleteProject(project)}>{deletingId === project.id ? 'Deleting…' : deleteErrorId === project.id ? 'Try deleting again' : 'Delete permanently'}</button></div>
      </div></div>}
    </article>;
  }

  if (error && !projects) return <main id="main" className="resume-shell"><ResumeError error={error} returnTo={`/workspace/resumes${returnQuery}`} /></main>;
  if (!projects) return <main id="main" className="resume-shell"><p role="status">Loading private resume projects…</p></main>;
  const latest = projects[0];
  const otherProjects = projects.slice(1);
  const pdfCount = projects.filter((project) => project.pdfStatus === 'pdf_ready').length;
  const inProgressCount = projects.filter((project) => (project.readiness?.readyCount || 0) < (project.readiness?.total || 4)).length;
  return <main id="main" className="resume-shell resume-workspace-shell">
    <header className="resume-hero"><div><span className="growth-eyebrow">Private workspace</span><h1>Resume Builder</h1><p>Continue your latest resume, finish the remaining steps, and download a private PDF when ready.</p></div><div className="resume-hero-actions">{latest && <Link className="btn btn-primary" href={projectHref(latest)}>Continue latest resume</Link>}<Link className={`btn ${latest ? 'btn-secondary' : 'btn-primary'}`} href={`/workspace/resumes/new${returnQuery||'?start=create'}`}>{latest ? 'New resume' : 'Create my resume'}</Link></div></header>
    <div className="resume-trust"><strong>Your information stays private.</strong><span>Drafts expire after 30 days.</span><span>AI wording help is optional and never adds facts you did not provide.</span></div>
    {deletedTitle && <p className="resume-delete-success" role="status">“{deletedTitle}” was permanently deleted.</p>}
    {latest ? <>
      <section className="resume-workspace-primary" aria-label="Latest resume and workspace summary">{projectCard(latest, true)}<aside className="resume-workspace-summary" aria-label="Workspace summary"><span className="growth-eyebrow">Workspace summary</span><strong>{projects.length} {projects.length === 1 ? 'resume' : 'resumes'}</strong><dl><div><dt>Latest saved</dt><dd>{workspaceDate(latest.updatedAt)}</dd></div><div><dt>Generated PDFs</dt><dd>{pdfCount}</dd></div><div><dt>Still in progress</dt><dd>{inProgressCount}</dd></div></dl><p>Private drafts expire after 30 days. Each card shows its exact expiry date when available.</p></aside></section>
      {otherProjects.length > 0 && <section className="resume-other-section" aria-labelledby="other-resumes-title"><div className="resume-other-heading"><span className="growth-eyebrow">Your workspace</span><h2 id="other-resumes-title">Other resumes</h2></div><div className="resume-other-grid">{otherProjects.map((project) => projectCard(project, false))}</div></section>}
    </> : <section className="resume-state" role="status" aria-labelledby="resumes-empty-title"><h2 id="resumes-empty-title">No private resumes yet.</h2><p>Start from scratch and add only facts you choose, or explicitly copy facts you already confirmed in ATS Resume Checker.</p><p>Edit every section, keep versions, and export a private PDF when you are ready.</p><Link className="btn btn-primary" href={`/workspace/resumes/new${returnQuery||'?start=create'}`}>Create my first resume</Link></section>}
  </main>;
}

export function NewResumeProject() {
  const searchParams = useSearchParams();
  const returnTo = coverLetterReturn(searchParams);
  const selectedTemplate = normalizeTemplate(searchParams.get('template'));
  const requestedTarget = searchParams.get('target') || '';
  const [title, setTitle] = useState('My resume');
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [targetCareerId, setTargetCareerId] = useState('');
  const [targetJobId, setTargetJobId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [submitError, setSubmitError] = useState<ApiError | null>(null);
  const createRequest = useRef<{ key: string; payload: string } | null>(null);
  const loadSequence = useRef(0);

  const loadOptionalDetails = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoadError(null);
    setCandidates(null);
    setTargets([]);
    setTargetCareerId('');
    setTargetJobId('');
    setSelected([]);
    try {
      const value = await api<{ candidates: Candidate[]; targets: Target[] }>('/v1/resume-projects?include=ats-candidates');
      if (sequence !== loadSequence.current) return;
      setCandidates(value.candidates);
      setTargets(value.targets);
      if (value.targets.some((target) => target.targetId === requestedTarget && target.targetType === 'job')) setTargetJobId(requestedTarget);
    } catch (caught) {
      if (sequence !== loadSequence.current) return;
      setCandidates([]);
      setTargets([]);
      setTargetCareerId('');
      setTargetJobId('');
      setSelected([]);
      setLoadError(caught as ApiError);
    }
  }, [requestedTarget]);

  useEffect(() => { void loadOptionalDetails(); }, [loadOptionalDetails]);

  async function createProject() {
    if (saving) return;
    const normalizedTitle = title.trim();
    if (!normalizedTitle || normalizedTitle.length > 160) {
      setSubmitError(Object.assign(new Error('JSON_REQUIRED'), { code: 'JSON_REQUIRED', status: 422 }));
      return;
    }
    setSaving(true);
    setSubmitError(null);
    const payload = JSON.stringify({ title: normalizedTitle, targetCareerId: targetCareerId || null, targetJobId: targetJobId || null, atsCandidateIds: selected, template: selectedTemplate });
    if (!createRequest.current || createRequest.current.payload !== payload) createRequest.current = { key: requestKey(), payload };
    const request = createRequest.current;
    const post = () => api<{ project: Project }>('/v1/resume-projects', {
      method: 'POST',
      headers: { 'Idempotency-Key': request.key },
      body: request.payload,
    });
    try {
      if (!csrfToken()) await api('/v1/auth/session');
      let value: { project: Project };
      try {
        value = await post();
      } catch (caught) {
        const error = caught as ApiError;
        if (error.code !== 'CSRF_REJECTED') throw error;
        await api('/v1/auth/session');
        value = await post();
      }
      createRequest.current = null;
      location.assign(`/workspace/resumes/${value.project.id}?template=${selectedTemplate}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`);
    } catch (caught) {
      setSubmitError(caught as ApiError);
      setSaving(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    void createProject();
  }

  const authError = submitError?.code === 'AUTH_REQUIRED' ? submitError : loadError?.code === 'AUTH_REQUIRED' ? loadError : null;
  if (authError) return <main id="main" className="resume-shell"><ResumeError error={authError} returnTo={`/workspace/resumes/new?template=${selectedTemplate}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}${requestedTarget ? `&target=${encodeURIComponent(requestedTarget)}` : ''}`} /></main>;

  const careerTargets = targets.filter((item) => item.targetType === 'career');
  const jobTargets = targets.filter((item) => item.targetType === 'job');
  const submitMessage = submitError?.code === 'CSRF_REJECTED'
    ? 'Your secure session needs to be refreshed. Reload this page, then try again.'
    : submitError?.status === 422
      ? 'Check the resume name, then try again.'
      : submitError?.status === 429
        ? 'Too many attempts. Wait a moment, then try again.'
        : submitError && submitError.status && submitError.status >= 500
          ? 'The resume could not be created right now. Your entries are still here—try again.'
          : submitError ? journeyErrorMessage(submitError, 'The resume could not be created. Try again.') : '';

  return <main id="main" className="resume-shell">
    <Link className="growth-back" href="/workspace/resumes">← My resumes</Link>
    <section className="resume-panel">
      <span className="growth-eyebrow">Private resume</span>
      <h1>Create a resume</h1>
      <p>Create a private draft, then add and confirm your experience, education, skills, and projects in the editor.</p>
      {loadError && <div className="growth-inline-error" role="status"><p>Optional details could not be loaded. You can still create a blank resume.</p><button className="btn btn-secondary" type="button" onClick={() => void loadOptionalDetails()}>Retry optional details</button></div>}
      {submitError && <div className="growth-inline-error" role="alert"><p>{submitMessage}</p><button className="btn btn-secondary" type="button" disabled={saving} onClick={() => void createProject()}>Try again</button></div>}
      <form className="resume-form" onSubmit={submit}>
        <label>Resume name<input required maxLength={160} placeholder="My resume" value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        {careerTargets.length || jobTargets.length ? <div className="resume-targets">
          {careerTargets.length ? <label>Target career (optional)<select value={targetCareerId} onChange={(event) => setTargetCareerId(event.target.value)}><option value="">Choose later</option>{careerTargets.map((item) => <option key={item.targetId} value={item.targetId}>{item.roleTitle}</option>)}</select></label> : null}
          {jobTargets.length ? <label>Target job (optional)<select value={targetJobId} onChange={(event) => setTargetJobId(event.target.value)}><option value="">Choose later</option>{jobTargets.map((item) => <option key={item.targetId} value={item.targetId}>{item.roleTitle}{item.companyName ? ` · ${item.companyName}` : ''}</option>)}</select></label> : null}
        </div> : candidates !== null && !loadError ? <p className="resume-confirm-message">No saved career or job targets yet. You can link one later.</p> : null}
        {candidates === null ? <p role="status">Loading optional details…</p> : candidates.length ? <fieldset><legend>Use confirmed ATS facts (optional)</legend><p>Select only facts you want copied into this private draft.</p><div className="resume-candidates">{candidates.map((item) => <label key={item.id}><input type="checkbox" checked={selected.includes(item.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} />{item.factText}</label>)}</div></fieldset> : !loadError ? <p className="resume-confirm-message">No confirmed ATS facts yet. You can add facts in the editor.</p> : null}
        <button className="btn btn-primary" disabled={saving}>{saving ? 'Creating resume…' : 'Create resume and start editing'}</button>
      </form>
    </section>
  </main>;
}

const DEFAULT_RESUME_SECTION_ORDER = ['summary', 'experience', 'skills', 'project', 'education', 'certification', 'language', 'award', 'custom'];

function displaySuggestion(suggestionText: string): { bulletIndex: number | null; text: string } {
  const match = suggestionText.match(/^\[aict-bullet:(\d+)\]\n([\s\S]+)$/);
  return match ? { bulletIndex: Number(match[1]), text: match[2] } : { bulletIndex: null, text: suggestionText };
}

export function ResumeEditor({ projectId }: { projectId: string }) {
  const searchParams = useSearchParams();
  const returnTo = coverLetterReturn(searchParams);
  type Details = Record<string, string>;
  type Entry = { id: string; details: Details; evidenceType?: string };
  type SavedSuggestion = { id: string; evidenceIds: string[]; suggestionText: string; decision: 'pending' | 'accepted' | 'rejected'; version: number };
  type EditorPayload = {
    project: { title: string; version: number; template?: ResumeTemplate; updatedAt?: string };
    evidence: Array<{ id: string; evidenceType: string; factText: string; details?: Details | null; sourceType?: string; userAsserted?: boolean; confirmed?: boolean; version?: number }>;
    sections?: Section[];
    suggestions?: SavedSuggestion[];
    versions: Array<{ id: string; createdAt?: string }>;
    exports: Array<{ id: string; versionId: string; status: string }>;
  };

  const [payload, setPayload] = useState<EditorPayload | null>(null);
  const [profile, setProfile] = useState<Details>({ fullName: '', email: '', phone: '', targetRole: '', location: '', linkedin: '', portfolio: '', github: '', summary: '' });
  const [skills, setSkills] = useState('');
  const [experiences, setExperiences] = useState<Entry[]>([]);
  const [projects, setProjects] = useState<Entry[]>([]);
  const [education, setEducation] = useState<Entry[]>([]);
  const [certifications, setCertifications] = useState<Entry[]>([]);
  const [languages, setLanguages] = useState<Entry[]>([]);
  const [awards, setAwards] = useState<Entry[]>([]);
  const [customSections, setCustomSections] = useState<Entry[]>([]);
  const [sectionOrder, setSectionOrder] = useState<string[]>(DEFAULT_RESUME_SECTION_ORDER);
  const [hiddenSections, setHiddenSections] = useState<string[]>([]);
  const [template, setTemplate] = useState<ResumeTemplate>('modern');
  const [wordingMode, setWordingMode] = useState<'original' | 'ai'>('original');
  const [suggestions, setSuggestions] = useState<SavedSuggestion[]>([]);
  const [accuracyConfirmed, setAccuracyConfirmed] = useState(false);
  const [status, setStatus] = useState<'loading' | 'idle' | 'saving' | 'saved' | 'error'>('loading');
  const [action, setAction] = useState<'polish' | 'decision' | 'generate' | 'download' | null>(null);
  const [message, setMessage] = useState('');
  const [generatedVersionId, setGeneratedVersionId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const assistantRef = useRef<HTMLHeadingElement>(null);
  const etagRef = useRef('"resume-1"');
  const versionRef = useRef(1);
  const loadedRef = useRef(false);
  const saveQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const hydratedDraftRef = useRef(false);
  const lastSavedContentHashRef = useRef('');
  const lastSavedTemplateRef = useRef<ResumeTemplate>('modern');

  const markOutputChanged = () => {
    setAccuracyConfirmed(false);
    setGeneratedVersionId(null);
    setPreviewUrl((current) => { if (current?.startsWith('blob:')) URL.revokeObjectURL(current); return null; });
  };
  const markSourceChanged = () => { markOutputChanged(); setSuggestions([]); };
  const updateProfile = (name: string, value: string) => { markSourceChanged(); setProfile((current) => ({ ...current, [name]: value })); };
  const updateEntry = (setter: React.Dispatch<React.SetStateAction<Entry[]>>, entryId: string, name: string, value: string) => { markSourceChanged(); setter((items) => items.map((item) => item.id === entryId ? { ...item, details: { ...item.details, [name]: value } } : item)); };
  const addEntry = (setter: React.Dispatch<React.SetStateAction<Entry[]>>, kind: string, details: Details) => { markSourceChanged(); setter((items) => [...items, { id: `resume_evidence_${kind}_${crypto.randomUUID()}`, details }]); };
  const openResumeAssistant = () => {
    assistantRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    assistantRef.current?.focus();
  };

  const load = useCallback(async () => {
    setStatus('loading'); setMessage('');
    try {
      const response = await fetch(`/v1/resume-projects/${projectId}`, { cache: 'no-store' });
      const next = await response.json() as EditorPayload & { $etag?: string };
      if (!response.ok) throw new Error('load');
      setPayload(next);
      versionRef.current = Number(next.project.version || 1);
      etagRef.current = next.$etag || `"${versionRef.current}"`;
      setTemplate(next.project.template || 'modern');
      setSuggestions(next.suggestions || []);
      const latestVersion = next.versions?.[0];
      const currentVersion = latestVersion?.createdAt && next.project.updatedAt
        && new Date(latestVersion.createdAt).getTime() >= new Date(next.project.updatedAt).getTime();
      setGeneratedVersionId(currentVersion ? latestVersion.id : null);
      const byType = (kind: string) => next.evidence.filter((item) => item.evidenceType === kind);
      const profileItem = byType('profile')[0];
      if (profileItem?.details) setProfile((current) => ({ ...current, ...profileItem.details }));
      else if (profileItem?.factText) {
        const lines = profileItem.factText.split('\n');
        setProfile((current) => ({ ...current, fullName: lines[0] || '', email: lines[1] || '', targetRole: lines[2] || '' }));
      }
      setSkills(byType('skills')[0]?.details?.skills || byType('skills')[0]?.factText || '');
      const summaryItem = byType('summary')[0];
      if (summaryItem) setProfile((current) => ({ ...current, summary: summaryItem.details?.summary || summaryItem.factText || '' }));
      setExperiences(byType('experience').map((item) => ({ id: item.id, details: item.details || { highlights: item.factText } })));
      setProjects(next.evidence.filter((item) => item.evidenceType === 'project' || item.evidenceType === 'projects').map((item) => ({ id: item.id, evidenceType: item.evidenceType, details: item.details || { highlights: item.factText } })));
      setEducation(byType('education').map((item) => ({ id: item.id, details: item.details || { school: item.factText } })));
      setCertifications(byType('certification').map((item) => ({ id: item.id, details: item.details || { name: item.factText } })));
      setLanguages(byType('language').map((item) => ({ id: item.id, details: item.details || { name: item.factText } })));
      setAwards(byType('award').map((item) => ({ id: item.id, details: item.details || { name: item.factText } })));
      setCustomSections(byType('custom').map((item) => ({ id: item.id, details: item.details || { content: item.factText } })));
      const savedOrder = (next.sections || []).map((item) => item.sectionType === 'projects' ? 'project' : item.sectionType).filter((value, index, values) => DEFAULT_RESUME_SECTION_ORDER.includes(value) && values.indexOf(value) === index);
      setSectionOrder([...savedOrder, ...DEFAULT_RESUME_SECTION_ORDER.filter((item) => !savedOrder.includes(item))]);
      const representedTypes = new Set((next.sections || []).map((item) => item.sectionType === 'projects' ? 'project' : item.sectionType));
      const hasEvidenceType = (kind: string) => kind === 'project' ? byType('project').length > 0 || byType('projects').length > 0 : byType(kind).length > 0;
      setHiddenSections(DEFAULT_RESUME_SECTION_ORDER.filter((kind) => hasEvidenceType(kind) && !representedTypes.has(kind)));
      loadedRef.current = true;
      setStatus('idle');
    } catch { setStatus('error'); setMessage('Your resume could not be loaded. Try again.'); }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => () => {
    if (previewUrl?.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const draft = useMemo(() => {
    const evidence: Array<{ id: string; evidenceType: string; factText: string; details?: Details; sourceType?: string; userAsserted?: boolean; confirmed?: boolean }> = [];
    const sections: Array<{ id: string; sectionType: string; evidenceIds: string[]; position: number }> = [];
    const add = (id: string, evidenceType: string, details: Details, values: string[]) => {
      const factText = values.map((value) => (value || '').trim()).filter(Boolean).join('\n');
      if (!factText) return;
      evidence.push({ id, evidenceType, factText, details });
      sections.push({ id: `resume_section_${evidenceType}_${id.slice(-16)}`, sectionType: evidenceType, evidenceIds: [id], position: sections.length });
    };
    const projectKey = projectId.replace(/[^A-Za-z0-9]/g, '').slice(-48) || 'draft';
    const existingByType = (kind: string) => payload?.evidence.find((item) => item.evidenceType === kind);
    const profileItem = existingByType('profile');
    const summaryItem = existingByType('summary');
    const skillsItem = existingByType('skills');
    add(profileItem?.id || `resume_evidence_profile_${projectKey}`, 'profile', profile, [profile.fullName, profile.email, profile.phone, profile.location, profile.linkedin, profile.portfolio, profile.github, profile.targetRole]);
    if (profile.summary.trim()) add(summaryItem?.id || `resume_evidence_summary_${projectKey}`, 'summary', { summary: profile.summary }, [profile.summary]);
    if (skills.trim()) add(skillsItem?.id || `resume_evidence_skills_${projectKey}`, 'skills', { skills }, [skills]);
    experiences.forEach((item) => add(item.id, 'experience', item.details, [item.details.role, item.details.employer, item.details.location, item.details.startDate || item.details.dates, item.details.current === 'true' ? 'Present' : item.details.endDate, item.details.highlights]));
    projects.forEach((item) => add(item.id, item.evidenceType === 'projects' ? 'projects' : 'project', item.details, [item.details.name, item.details.role, item.details.link, item.details.highlights]));
    education.forEach((item) => add(item.id, 'education', item.details, [item.details.school, item.details.qualification, item.details.dates]));
    certifications.forEach((item) => add(item.id, 'certification', item.details, [item.details.name, item.details.issuer, item.details.date]));
    languages.forEach((item) => add(item.id, 'language', item.details, [item.details.name, item.details.level]));
    awards.forEach((item) => add(item.id, 'award', item.details, [item.details.name, item.details.issuer, item.details.date]));
    customSections.forEach((item) => add(item.id, 'custom', item.details, [item.details.title, item.details.content]));
    const representedIds = new Set([
      profileItem?.id,
      summaryItem?.id,
      skillsItem?.id,
      ...experiences.map((item) => item.id),
      ...projects.map((item) => item.id),
      ...education.map((item) => item.id),
      ...certifications.map((item) => item.id),
      ...languages.map((item) => item.id),
      ...awards.map((item) => item.id),
      ...customSections.map((item) => item.id),
    ].filter((value): value is string => Boolean(value)));
    const preserved = (payload?.evidence || []).filter((item) => !representedIds.has(item.id));
    const preservedIds = new Set(preserved.map((item) => item.id));
    for (const item of preserved) {
      evidence.push({
        id: item.id,
        evidenceType: item.evidenceType,
        factText: item.factText,
        ...(item.details ? { details: item.details } : {}),
        sourceType: item.sourceType,
        userAsserted: item.userAsserted,
        confirmed: item.confirmed,
      });
    }
    for (const item of payload?.sections || []) {
      const evidenceIds = item.evidenceIds.filter((evidenceId) => preservedIds.has(evidenceId));
      if (evidenceIds.length) sections.push({ ...item, evidenceIds, position: sections.length });
    }
    const normalizedType = (kind: string) => kind === 'projects' ? 'project' : kind;
    const visibleSections = sections
      .filter((item) => item.sectionType === 'profile' || !hiddenSections.includes(normalizedType(item.sectionType)))
      .sort((a, b) => {
        if (a.sectionType === 'profile') return -1;
        if (b.sectionType === 'profile') return 1;
        return sectionOrder.indexOf(normalizedType(a.sectionType)) - sectionOrder.indexOf(normalizedType(b.sectionType));
      })
      .map((item, position) => ({ ...item, position }));
    return { evidence, sections: visibleSections, template };
  }, [profile, skills, experiences, projects, education, certifications, languages, awards, customSections, sectionOrder, hiddenSections, template, projectId, payload]);

  const draftContentHash = useMemo(() => JSON.stringify({ evidence: draft.evidence, sections: draft.sections }), [draft.evidence, draft.sections]);

  useEffect(() => {
    if (!loadedRef.current || hydratedDraftRef.current) return;
    lastSavedContentHashRef.current = draftContentHash;
    lastSavedTemplateRef.current = template;
    hydratedDraftRef.current = true;
  }, [draftContentHash, template]);

  useEffect(() => {
    if (!hydratedDraftRef.current) return;
    setAccuracyConfirmed(false);
  }, [draftContentHash, template]);

  const saveDraft = useCallback(async (quiet = false): Promise<boolean> => {
    if (!loadedRef.current) return false;
    const queuedDraft = draft;
    const queuedContentHash = draftContentHash;
    const queuedTemplate = template;
    const task = async (): Promise<boolean> => {
      const contentChanged = lastSavedContentHashRef.current !== queuedContentHash;
      const templateChanged = lastSavedTemplateRef.current !== queuedTemplate;
      if (!contentChanged && !templateChanged) {
        if (!quiet) setStatus('saved');
        return true;
      }
      if (!quiet) setStatus('saving');
      try {
        const response = await checkedFetch(contentChanged ? `/v1/resume-projects/${projectId}/drafts` : `/v1/resume-projects/${projectId}`, {
          method: contentChanged ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': idem(), 'If-Match': etagRef.current },
          body: JSON.stringify(contentChanged ? queuedDraft : { template: queuedTemplate }),
        });
        const next = await response.json() as { $etag?: string; version?: number; error?: { code?: string } };
        if (!response.ok) throw new Error(next.error?.code || 'save');
        versionRef.current = Number(next.version || versionRef.current + 1);
        etagRef.current = next.$etag || `"${versionRef.current}"`;
        lastSavedContentHashRef.current = queuedContentHash;
        lastSavedTemplateRef.current = queuedTemplate;
        if (contentChanged) setSuggestions([]);
        if (!quiet) { setStatus('saved'); setMessage(''); }
        return true;
      } catch {
        setStatus('error');
        setMessage('Changes were not saved. Your entries are still here—try again.');
        return false;
      }
    };
    const queued = saveQueueRef.current.then(task, task);
    saveQueueRef.current = queued;
    return queued;
  }, [draft, draftContentHash, projectId, template]);

  useEffect(() => {
    if (!loadedRef.current) return;
    const timer = window.setTimeout(() => { void saveDraft(); }, 700);
    return () => window.clearTimeout(timer);
  }, [draftContentHash, draft.evidence.length, template, saveDraft]);

  const missing = useMemo(() => {
    const items: string[] = [];
    if (!profile.fullName.trim()) items.push('Full name');
    if (!profile.email.trim() && !profile.phone.trim()) items.push('Email or phone');
    if (!profile.targetRole.trim()) items.push('Target role');
    const hasEntryContent = (items: Entry[]) => items.some((item) => Object.values(item.details).some((value) => value.trim()));
    const hasContent = Boolean(profile.summary.trim() || skills.trim() || hasEntryContent(experiences) || hasEntryContent(projects) || hasEntryContent(education) || hasEntryContent(certifications) || hasEntryContent(languages) || hasEntryContent(awards) || hasEntryContent(customSections));
    if (!hasContent) items.push('At least one content section');
    if (!accuracyConfirmed) items.push('Truth confirmation');
    return items;
  }, [profile, skills, experiences, projects, education, certifications, languages, awards, customSections, accuracyConfirmed]);

  const improve = async () => {
    markOutputChanged();
    setAction('polish'); setMessage('');
    if (!await saveDraft(true)) { setAction(null); return; }
    try {
      const response = await checkedFetch(`/v1/resume-projects/${projectId}/polish`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': idem(), 'If-Match': etagRef.current }, body: '{}',
      });
      const next = await response.json() as { $etag?: string; projectVersion?: number; suggestions?: SavedSuggestion[] };
      if (!response.ok || !next.suggestions) throw new Error('polish');
      versionRef.current = Number(next.projectVersion || versionRef.current + 1);
      etagRef.current = next.$etag || `"${versionRef.current}"`;
      setSuggestions(next.suggestions);
      setAccuracyConfirmed(false);
      if (!next.suggestions.length) setMessage('AI did not find a safe wording change. Your original text is unchanged.');
    } catch {
      setWordingMode('original');
      setMessage('AI wording is unavailable. Your original text is safe and you can still generate.');
    } finally { setAction(null); }
  };

  const decideSuggestion = async (suggestion: SavedSuggestion, decision: 'accepted' | 'rejected') => {
    markOutputChanged();
    setAction('decision');
    setMessage('');
    try {
      const response = await checkedFetch(`/v1/resume-suggestions/${suggestion.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': idem(), 'If-Match': `"${suggestion.version}"` }, body: JSON.stringify({ decision }),
      });
      const next = await response.json() as { $etag?: string; projectVersion?: number; suggestion?: { version?: number } };
      if (!response.ok) throw new Error('decision');
      versionRef.current = Number(next.projectVersion || versionRef.current + 1);
      etagRef.current = next.$etag || `"${versionRef.current}"`;
      setSuggestions((items) => items.map((item) => item.id === suggestion.id ? { ...item, decision, version: Number(next.suggestion?.version || item.version + 1) } : item));
    } catch { setMessage('That wording choice was not saved. Try again.'); }
    finally { setAction(null); }
  };

  const preparePreview = async (versionId: string): Promise<string> => {
    const response = await checkedFetch(`/v1/resume-versions/${versionId}/exports`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': idem() }, body: JSON.stringify({ template }),
    });
    const next = await response.json() as { export?: { downloadUrl?: string } };
    const downloadUrl = next.export?.downloadUrl;
    if (!response.ok || !downloadUrl) throw new Error('preview');
    const pdfResponse = await fetch(downloadUrl, { credentials: 'same-origin' });
    if (!pdfResponse.ok) throw new Error('preview');
    const blobUrl = URL.createObjectURL(await pdfResponse.blob());
    setPreviewUrl((current) => { if (current?.startsWith('blob:')) URL.revokeObjectURL(current); return blobUrl; });
    return blobUrl;
  };

  const generate = async () => {
    if (missing.length) return;
    setAction('generate'); setMessage('');
    const contentChangedBeforeSave = lastSavedContentHashRef.current !== draftContentHash;
    if (!await saveDraft(true)) { setAction(null); return; }
    try {
      const pending = (contentChangedBeforeSave ? [] : suggestions).filter((item) => item.decision === 'pending');
      for (const suggestion of pending) {
        const response = await checkedFetch(`/v1/resume-suggestions/${suggestion.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': idem(), 'If-Match': `"${suggestion.version}"` }, body: JSON.stringify({ decision: 'rejected' }),
        });
        const nextDecision = await response.json() as { $etag?: string; projectVersion?: number };
        if (!response.ok) throw new Error('decision');
        versionRef.current = Number(nextDecision.projectVersion || versionRef.current + 1);
        etagRef.current = nextDecision.$etag || `"${versionRef.current}"`;
        setAccuracyConfirmed(false);
      }
      const response = await checkedFetch(`/v1/resume-projects/${projectId}/versions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': idem(), 'If-Match': etagRef.current }, body: JSON.stringify({ accuracyConfirmed: true }),
      });
      const next = await response.json() as { $etag?: string; projectVersion?: number; id?: string; version?: { id?: string } };
      if (!response.ok) throw new Error('generate');
      versionRef.current = Number(next.projectVersion || versionRef.current + 1);
      etagRef.current = next.$etag || `"${versionRef.current}"`;
      const versionId = next.version?.id || next.id;
      if (!versionId) throw new Error('generate');
      setGeneratedVersionId(versionId);
      setSuggestions((items) => items.map((item) => item.decision === 'pending' ? { ...item, decision: 'rejected' } : item));
      try {
        await preparePreview(versionId);
        setMessage('Your resume is ready. Review the preview, then download the PDF.');
        window.setTimeout(() => previewRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 0);
      } catch {
        setMessage('Your resume was generated, but the PDF preview could not be prepared. Use Preview or Download PDF to try the export again.');
      }
    } catch { setMessage('Your resume could not be generated. Your information is safe—try again.'); }
    finally { setAction(null); }
  };

  const showPreview = async () => {
    if (!generatedVersionId) return;
    if (!previewUrl) {
      setAction('download'); setMessage('');
      try { await preparePreview(generatedVersionId); }
      catch { setMessage('The PDF preview could not be prepared. Try again.'); }
      finally { setAction(null); }
    }
    window.setTimeout(() => previewRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 0);
  };

  const download = async () => {
    if (!generatedVersionId) return;
    setAction('download'); setMessage('');
    try {
      const url = previewUrl || await preparePreview(generatedVersionId);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${payload?.project.title || 'resume'}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch { setMessage('The PDF could not be prepared. Try again.'); }
    finally { setAction(null); }
  };

  if (status === 'loading') return <div className="workspace-shell"><p>Loading your resume…</p></div>;
  if (!payload) return <div className="workspace-shell"><p className="journey-error">{message}</p><button className="btn btn-primary" type="button" onClick={() => void load()}>Try again</button></div>;

  const templateOptions: Array<{ value: ResumeTemplate; name: string; use: string }> = [
    { value: 'modern', name: 'ATS Professional', use: 'Best default for most roles and applicant tracking systems.' },
    { value: 'contemporary-clean', name: 'Modern', use: 'A clean visual hierarchy for product, creative, and growth roles.' },
    { value: 'executive', name: 'Executive', use: 'Leadership emphasis for senior and management roles.' },
  ];
  const templateSuggestion = /engineer|developer|data|technical/i.test(profile.targetRole) ? 'Tech Compact' : /student|graduate|intern/i.test(profile.targetRole) ? 'Graduate' : /director|head|executive|vp/i.test(profile.targetRole) ? 'Executive' : 'ATS Professional';
  const requiredMissing = missing.filter((item) => item !== 'Truth confirmation');
  const taskbarStatus = requiredMissing.length
    ? `Missing: ${requiredMissing.join(', ')}`
    : generatedVersionId
      ? 'Generated resume is current'
      : accuracyConfirmed
        ? 'Ready to generate'
        : 'Ready for accuracy confirmation';
  return <div className="workspace-shell resume-guided-shell">
    <header className="resume-guided-header"><div><p className="eyebrow">Private Resume Builder</p><h1>{payload.project.title}</h1><p className="workspace-lede">Fill in your information once, choose a style, and generate a private PDF.</p></div><Link className="btn btn-secondary" href="/workspace/resumes">Back to resumes</Link></header>
    <section className="resume-taskbar" role="region" aria-label="Resume completion">
      <div className={`resume-save-state is-${status}`}><span className="resume-status-dot" aria-hidden="true" /><strong>{status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : 'Changes save automatically'}</strong></div>
      <div className="resume-taskbar-missing"><span>{taskbarStatus}</span></div>
      {generatedVersionId && <div className="resume-taskbar-actions"><button className="btn btn-secondary" type="button" disabled={action !== null} onClick={() => void showPreview()}><svg data-testid="preview-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.75" /></svg>Preview</button><button className="btn btn-primary" type="button" disabled={action !== null} onClick={() => void download()}><svg data-testid="download-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v11m0 0 4-4m-4 4-4-4M5 19h14" /></svg>Download PDF</button></div>}
    </section>
    <div className="resume-guided-grid">
      <main className="workspace-main-column" inert={action !== null}>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>1</span><div><h2>Contact & target role</h2><p>Required information used at the top of your resume.</p></div></div>
          <div className="resume-field-grid"><label>Full name<input value={profile.fullName} onChange={(event) => updateProfile('fullName', event.target.value)} autoComplete="name" /></label><label>Email<input type="email" value={profile.email} onChange={(event) => updateProfile('email', event.target.value)} autoComplete="email" /></label><label>Phone<input value={profile.phone} onChange={(event) => updateProfile('phone', event.target.value)} autoComplete="tel" /></label><label>Target role<input value={profile.targetRole} onChange={(event) => updateProfile('targetRole', event.target.value)} /></label><label>Location<input value={profile.location} onChange={(event) => updateProfile('location', event.target.value)} autoComplete="address-level2" /></label><label>LinkedIn<input type="url" value={profile.linkedin} onChange={(event) => updateProfile('linkedin', event.target.value)} placeholder="https://linkedin.com/in/..." /></label><label>Portfolio or website<input type="url" value={profile.portfolio} onChange={(event) => updateProfile('portfolio', event.target.value)} /></label><label>GitHub<input type="url" value={profile.github} onChange={(event) => updateProfile('github', event.target.value)} /></label></div>
          <button className="resume-ai-jump" type="button" onClick={openResumeAssistant}>Get summary wording help</button>
          <label>Professional summary<textarea rows={4} value={profile.summary} onChange={(event) => updateProfile('summary', event.target.value)} placeholder="A short overview of your experience and strengths." /></label>
        </section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>2</span><div><h2>Work experience</h2><p>Add your most relevant roles. You can skip this section.</p></div></div><button className="resume-ai-jump" type="button" onClick={openResumeAssistant}>Get experience wording help</button>
          {experiences.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Experience {index + 1}</h3><div className="resume-field-grid"><label>Job title<input value={entry.details.role || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'role', event.target.value)} /></label><label>Employer<input value={entry.details.employer || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'employer', event.target.value)} /></label><label>Work location<input value={entry.details.location || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'location', event.target.value)} /></label><label>Start date<input value={entry.details.startDate || entry.details.dates || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'startDate', event.target.value)} placeholder="Jan 2022" /></label><label>End date<input value={entry.details.endDate || ''} disabled={entry.details.current === 'true'} onChange={(event) => updateEntry(setExperiences, entry.id, 'endDate', event.target.value)} placeholder="Mar 2025" /></label></div><label className="resume-inline-check"><input type="checkbox" checked={entry.details.current === 'true'} onChange={(event) => updateEntry(setExperiences, entry.id, 'current', String(event.target.checked))} /> Current role</label><label>Achievement bullets<textarea aria-label="Achievement bullets" rows={5} value={entry.details.highlights || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'highlights', event.target.value)} placeholder="One achievement per line. Start with an action and include the result when known." /></label></div>)}
          <button className="btn btn-secondary" type="button" onClick={() => addEntry(setExperiences, 'experience', { role: '', employer: '', location: '', startDate: '', endDate: '', current: 'false', highlights: '' })}>Add another experience</button>
        </section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>3</span><div><h2>Skills</h2><p>List skills that support your target role.</p></div></div><label>Skills<textarea rows={4} value={skills} onChange={(event) => { markSourceChanged(); setSkills(event.target.value); }} placeholder="Product strategy, user research, analytics" /></label></section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>4</span><div><h2>Projects</h2><p>Add selected work, portfolio projects, or independent projects. Optional.</p></div></div><button className="resume-ai-jump" type="button" onClick={openResumeAssistant}>Get project wording help</button>
          {projects.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Project {index + 1}</h3><div className="resume-field-grid"><label>Project name<input value={entry.details.name || ''} onChange={(event) => updateEntry(setProjects, entry.id, 'name', event.target.value)} /></label><label>Your role<input value={entry.details.role || ''} onChange={(event) => updateEntry(setProjects, entry.id, 'role', event.target.value)} /></label><label>Link<input value={entry.details.link || ''} onChange={(event) => updateEntry(setProjects, entry.id, 'link', event.target.value)} /></label></div><label>Highlights<textarea rows={4} value={entry.details.highlights || ''} onChange={(event) => updateEntry(setProjects, entry.id, 'highlights', event.target.value)} /></label></div>)}
          <button className="btn btn-secondary" type="button" onClick={() => addEntry(setProjects, 'project', { name: '', role: '', link: '', highlights: '' })}>Add project</button>
        </section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>5</span><div><h2>Education</h2><p>Add relevant education or credentials. Optional.</p></div></div>
          {education.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Education {index + 1}</h3><div className="resume-field-grid"><label>School or provider<input value={entry.details.school || ''} onChange={(event) => updateEntry(setEducation, entry.id, 'school', event.target.value)} /></label><label>Qualification<input value={entry.details.qualification || ''} onChange={(event) => updateEntry(setEducation, entry.id, 'qualification', event.target.value)} /></label><label>Dates<input value={entry.details.dates || ''} onChange={(event) => updateEntry(setEducation, entry.id, 'dates', event.target.value)} /></label></div></div>)}
          <button className="btn btn-secondary" type="button" onClick={() => addEntry(setEducation, 'education', { school: '', qualification: '', dates: '' })}>Add education</button>
        </section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>6</span><div><h2>Additional sections</h2><p>Add only sections that strengthen this application.</p></div></div>
          {certifications.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Certification {index + 1}</h3><div className="resume-field-grid"><label>Certification name<input value={entry.details.name || ''} onChange={(event) => updateEntry(setCertifications, entry.id, 'name', event.target.value)} /></label><label>Issuer<input value={entry.details.issuer || ''} onChange={(event) => updateEntry(setCertifications, entry.id, 'issuer', event.target.value)} /></label><label>Date<input value={entry.details.date || ''} onChange={(event) => updateEntry(setCertifications, entry.id, 'date', event.target.value)} /></label></div></div>)}
          {languages.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Language {index + 1}</h3><div className="resume-field-grid"><label>Language<input value={entry.details.name || ''} onChange={(event) => updateEntry(setLanguages, entry.id, 'name', event.target.value)} /></label><label>Proficiency<input value={entry.details.level || ''} onChange={(event) => updateEntry(setLanguages, entry.id, 'level', event.target.value)} /></label></div></div>)}
          {awards.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Award {index + 1}</h3><div className="resume-field-grid"><label>Award name<input value={entry.details.name || ''} onChange={(event) => updateEntry(setAwards, entry.id, 'name', event.target.value)} /></label><label>Award issuer<input value={entry.details.issuer || ''} onChange={(event) => updateEntry(setAwards, entry.id, 'issuer', event.target.value)} /></label><label>Award date<input value={entry.details.date || ''} onChange={(event) => updateEntry(setAwards, entry.id, 'date', event.target.value)} /></label></div></div>)}
          {customSections.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Custom section {index + 1}</h3><label>Section title<input value={entry.details.title || ''} onChange={(event) => updateEntry(setCustomSections, entry.id, 'title', event.target.value)} /></label><label>Section content<textarea rows={4} value={entry.details.content || ''} onChange={(event) => updateEntry(setCustomSections, entry.id, 'content', event.target.value)} /></label></div>)}
          <div className="button-row resume-additional-actions"><button className="btn btn-secondary" type="button" onClick={() => addEntry(setCertifications, 'certification', { name: '', issuer: '', date: '' })}>Add certification</button><button className="btn btn-secondary" type="button" onClick={() => addEntry(setLanguages, 'language', { name: '', level: '' })}>Add language</button><button className="btn btn-secondary" type="button" onClick={() => addEntry(setAwards, 'award', { name: '', issuer: '', date: '' })}>Add award</button><button className="btn btn-secondary" type="button" onClick={() => addEntry(setCustomSections, 'custom', { title: '', content: '' })}>Add custom section</button></div>
        </section>
        <fieldset className="journey-card resume-section-organizer"><legend>Resume section order and visibility</legend><p>Move sections into the order you want in the generated resume, or hide one without deleting its saved content.</p>{sectionOrder.map((kind, index) => <div key={kind}><strong>{({ summary: 'Summary', experience: 'Experience', skills: 'Skills', project: 'Projects', education: 'Education', certification: 'Certifications', language: 'Languages', award: 'Awards', custom: 'Custom sections' } as Record<string, string>)[kind] || kind}</strong><div className="button-row"><button type="button" className="btn btn-secondary" disabled={index === 0} onClick={() => { markOutputChanged(); setSectionOrder((items) => { const next = [...items]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; }); }}>Move up</button><button type="button" className="btn btn-secondary" disabled={index === sectionOrder.length - 1} onClick={() => { markOutputChanged(); setSectionOrder((items) => { const next = [...items]; [next[index], next[index + 1]] = [next[index + 1], next[index]]; return next; }); }}>Move down</button><button type="button" className="btn btn-secondary" onClick={() => { markOutputChanged(); setHiddenSections((items) => items.includes(kind) ? items.filter((item) => item !== kind) : [...items, kind]); }}>{hiddenSections.includes(kind) ? 'Show' : 'Hide'}</button></div></div>)}</fieldset>
      </main>
      <aside className="workspace-side-column resume-build-panel">
        <section className="journey-card" id="resume-assistant"><p className="eyebrow">Optional AI help</p><h2 ref={assistantRef} tabIndex={-1}>Resume Assistant</h2><p>{wordingMode === 'ai' ? 'Review the AI options below before generating.' : 'Your original wording stays in place unless you accept an AI option.'}</p>
          <button className="btn btn-secondary" type="button" disabled={action !== null || !draft.evidence.some((item) => ['summary', 'experience', 'project', 'projects'].includes(item.evidenceType) && item.factText.trim())} onClick={() => { setWordingMode('ai'); void improve(); }}>{action === 'polish' ? 'Improving…' : 'Improve my wording'}</button>
          <p className="journey-note">Only your summary, experience highlights, and project text are sent to the configured AI provider. Contact details, skills, education, and unsupported legacy fields stay private. AI must not invent facts; review every change before using it.</p>
          {suggestions.map((suggestion) => { const source = draft.evidence.find((item) => item.id === suggestion.evidenceIds[0]); const display = displaySuggestion(suggestion.suggestionText); const original = display.bulletIndex === null ? source?.factText || '' : String(source?.details?.highlights || '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean)[display.bulletIndex] || ''; return <article className="resume-wording-review" key={suggestion.id}><div><strong>{display.bulletIndex === null ? 'Original' : `Original achievement ${display.bulletIndex + 1}`}</strong><p>{original}</p></div><div><strong>AI option</strong><SafeStructuredText value={display.text} /></div><div className="button-row"><button className="btn btn-secondary" type="button" disabled={action !== null} onClick={() => void decideSuggestion(suggestion, 'rejected')}>Use original</button><button className="btn btn-secondary" type="button" disabled={action !== null} onClick={() => void decideSuggestion(suggestion, 'accepted')}>Use AI wording</button></div></article>; })}
        </section>
        <fieldset className="journey-card resume-template-picker" disabled={action !== null}><legend>Resume templates</legend><p className="journey-note"><strong>Suggested for your target role:</strong> {templateSuggestion}. Templates change visual theme and spacing; you control section order above.</p>{templateOptions.map((option) => <label className={`resume-template-card${template === option.value ? ' is-selected' : ''}`} key={option.value}><input type="radio" name="template" value={option.value} checked={template === option.value} onChange={() => { markOutputChanged(); setTemplate(option.value); }} /><span><strong>{option.name}</strong><small>{option.use}</small><em>Preview: {option.name}</em></span></label>)}<details><summary>More templates</summary><div className="resume-more-templates">{RESUME_TEMPLATE_OPTIONS.filter((item) => !templateOptions.some((option) => option.value === item.key)).map((item) => <label key={item.key}><input type="radio" name="template" checked={template === item.key} onChange={() => { markOutputChanged(); setTemplate(item.key); }} /> {item.name}</label>)}</div></details></fieldset>
        <section className="journey-card resume-generate-card">{missing.filter((item) => item !== 'Truth confirmation').length > 0 && <div className="resume-missing" role="status"><strong>To generate, add:</strong><ul>{missing.filter((item) => item !== 'Truth confirmation').map((item) => <li key={item}>{item}</li>)}</ul></div>}<label className="resume-truth"><input type="checkbox" checked={accuracyConfirmed} disabled={action !== null} onChange={(event) => setAccuracyConfirmed(event.target.checked)} /> <span>I confirm the information in this resume is accurate and mine to use.</span></label>{!accuracyConfirmed && <p className="resume-disabled-reason">Confirm the information below to generate.</p>}<button className="btn btn-primary resume-primary-action" type="button" disabled={missing.length > 0 || action !== null} onClick={() => void generate()}>{action === 'generate' ? 'Generating…' : generatedVersionId ? 'Regenerate my resume' : 'Generate my resume'}</button>{!generatedVersionId && <p className="resume-disabled-reason">Generate a resume before previewing or downloading.</p>}<div className="button-row"><button className="btn btn-secondary" type="button" disabled={!generatedVersionId || action !== null} onClick={() => void showPreview()}>Preview resume</button><button className="btn btn-secondary" type="button" disabled={!generatedVersionId || action !== null} onClick={() => void download()}>{action === 'download' ? 'Preparing PDF…' : 'Download PDF'}</button></div>{returnTo && generatedVersionId && <Link className="btn btn-secondary" href={returnTo}>Continue to Cover Letter</Link>}<p className={`resume-save-state resume-save-${status}`} aria-live="polite">{status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : 'Changes save automatically'}</p>{message && <p className={status === 'error' ? 'journey-error' : 'journey-note'} role="status">{message}</p>}</section>
      </aside>
    </div>
    {previewUrl && <section className="journey-card resume-pdf-preview" ref={previewRef} aria-label="Generated resume preview"><div className="resume-preview-heading"><div><p className="eyebrow">PDF preview</p><h2>Review before downloading</h2></div><button className="btn btn-primary" type="button" onClick={() => void download()}>Download PDF</button></div><iframe title="Generated resume PDF preview" src={previewUrl} /></section>}
  </div>;
}
