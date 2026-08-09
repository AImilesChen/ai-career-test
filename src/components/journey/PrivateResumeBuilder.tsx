'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { journeyErrorMessage } from '@/lib/journey-error-copy';
import { normalizeResumeTemplate, RESUME_TEMPLATE_OPTIONS, type ResumeTemplate } from '@/lib/resume-templates';
import { SafeStructuredText } from '@/components/SafeStructuredText';

type ApiError = Error & { code?: string; status?: number };
type Project = { id: string; title: string; template: ResumeTemplate; status: string; version: number; updatedAt: string };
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
  return <section className="resume-state" role="alert"><h1>Resume Builder is unavailable.</h1><p>{journeyErrorMessage(error, 'Resume Builder could not be loaded.')}</p><Link className="btn btn-secondary" href="/workspace">Back to workspace</Link></section>;
}

export function ResumeProjectList() {
  const searchParams = useSearchParams();
  const returnTo = coverLetterReturn(searchParams);
  const returnQuery = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : '';
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteErrorId, setDeleteErrorId] = useState<string | null>(null);
  const [deletedTitle, setDeletedTitle] = useState<string | null>(null);
  const deleteKeysRef = useRef(new Map<string, string>());
  const deleteTriggersRef = useRef(new Map<string, HTMLButtonElement>());
  const confirmActionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { void api<{ projects: Project[] }>('/v1/resume-projects').then((value) => setProjects(value.projects)).catch(setError); }, []);
  useEffect(() => {
    if (!confirmingId) return;
    const action = confirmActionRef.current;
    action?.focus();
    const scrollTimer = window.setTimeout(() => action?.scrollIntoView?.({ block: 'center' }), 0);
    return () => window.clearTimeout(scrollTimer);
  }, [confirmingId]);

  function openConfirmation(projectId: string) {
    setDeletedTitle(null);
    setDeleteErrorId(null);
    setConfirmingId(projectId);
  }

  function cancelConfirmation() {
    const projectId = confirmingId;
    setConfirmingId(null);
    setDeleteErrorId(null);
    if (projectId) setTimeout(() => deleteTriggersRef.current.get(projectId)?.focus(), 0);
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

  if (error && !projects) return <main id="main" className="resume-shell"><ResumeError error={error} returnTo={`/workspace/resumes${returnQuery}`} /></main>;
  if (!projects) return <main id="main" className="resume-shell"><p role="status">Loading private resume projects…</p></main>;
  return <main id="main" className="resume-shell">
    <header className="resume-hero"><div><span className="growth-eyebrow">Private workspace</span><h1>Resume Builder</h1><p>Build from confirmed facts, decide every suggestion, preserve versions, and export a private PDF.</p></div><Link className="btn btn-primary" href={`/workspace/resumes/new${returnQuery}`}>New resume</Link></header>
    <div className="resume-trust"><strong>Evidence-first</strong><span>No upload or parsing is added here.</span><span>Private drafts expire after 30 days.</span></div>
    {deletedTitle && <p className="resume-delete-success" role="status">“{deletedTitle}” was permanently deleted.</p>}
    {projects.length ? <section className="resume-grid" aria-label="Resume projects">{projects.map((project) => <article className="resume-card" key={project.id}>
      <span>{project.status} · Version {project.version}</span><h2>{project.title}</h2><p>Updated {project.updatedAt.slice(0, 10)}</p>
      <div className="resume-card-actions"><Link className="btn btn-secondary" href={`/workspace/resumes/${project.id}?template=${project.template}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`}>Continue editing</Link><button ref={(element) => { if (element) deleteTriggersRef.current.set(project.id, element); else deleteTriggersRef.current.delete(project.id); }} className="resume-delete-trigger" type="button" aria-label={`Delete ${project.title}`} disabled={Boolean(deletingId)} onClick={() => openConfirmation(project.id)}>Delete</button></div>
      {confirmingId === project.id && <div className="resume-delete-confirm" role="alertdialog" aria-labelledby={`resume-delete-title-${project.id}`}>
        <strong id={`resume-delete-title-${project.id}`}>Delete “{project.title}”?</strong>
        <p>This permanently removes this private draft, its saved versions, and access to exported PDFs. This action cannot be undone.</p>
        {deleteErrorId === project.id && <p className="resume-delete-error" role="alert">This resume could not be deleted. Your draft is still available.</p>}
        <div><button className="btn btn-secondary" type="button" disabled={deletingId === project.id} onClick={cancelConfirmation}>Cancel</button><button ref={confirmActionRef} className="btn resume-delete-danger" type="button" disabled={deletingId === project.id} onClick={() => void deleteProject(project)}>{deletingId === project.id ? 'Deleting…' : deleteErrorId === project.id ? 'Try deleting again' : 'Delete permanently'}</button></div>
      </div>}
    </article>)}</section> : <section className="resume-state" role="status" aria-labelledby="resumes-empty-title"><h2 id="resumes-empty-title">No private resumes yet.</h2><p>Start from scratch and add only facts you choose, or explicitly copy facts you already confirmed in ATS Resume Checker.</p><p>Edit every section, keep versions, and export a private PDF when you are ready.</p><Link className="btn btn-primary" href={`/workspace/resumes/new${returnQuery}`}>Create my first resume</Link></section>}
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
  if (authError) return <main id="main" className="resume-shell"><ResumeError error={authError} returnTo={`/workspace/resumes/new?template=${selectedTemplate}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`} /></main>;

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

export function ResumeEditor({ projectId }: { projectId: string }) {
  const searchParams = useSearchParams();
  const returnTo = coverLetterReturn(searchParams);
  type Details = Record<string, string>;
  type Entry = { id: string; details: Details; evidenceType?: string };
  type SavedSuggestion = { id: string; evidenceIds: string[]; suggestionText: string; decision: 'pending' | 'accepted' | 'rejected'; version: number };
  type EditorPayload = {
    project: { title: string; version: number; template?: ResumeTemplate };
    evidence: Array<{ id: string; evidenceType: string; factText: string; details?: Details | null; sourceType?: string; userAsserted?: boolean; confirmed?: boolean; version?: number }>;
    sections?: Section[];
    suggestions?: SavedSuggestion[];
    versions: Array<{ id: string }>;
    exports: Array<{ id: string; versionId: string; status: string }>;
  };

  const [payload, setPayload] = useState<EditorPayload | null>(null);
  const [profile, setProfile] = useState<Details>({ fullName: '', email: '', phone: '', targetRole: '', summary: '' });
  const [skills, setSkills] = useState('');
  const [experiences, setExperiences] = useState<Entry[]>([]);
  const [projects, setProjects] = useState<Entry[]>([]);
  const [education, setEducation] = useState<Entry[]>([]);
  const [template, setTemplate] = useState<ResumeTemplate>('modern');
  const [wordingMode, setWordingMode] = useState<'original' | 'ai'>('original');
  const [suggestions, setSuggestions] = useState<SavedSuggestion[]>([]);
  const [accuracyConfirmed, setAccuracyConfirmed] = useState(false);
  const [status, setStatus] = useState<'loading' | 'idle' | 'saving' | 'saved' | 'error'>('loading');
  const [action, setAction] = useState<'polish' | 'decision' | 'generate' | 'download' | null>(null);
  const [message, setMessage] = useState('');
  const [generatedVersionId, setGeneratedVersionId] = useState<string | null>(null);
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
  };
  const updateProfile = (name: string, value: string) => { markOutputChanged(); setProfile((current) => ({ ...current, [name]: value })); };
  const updateEntry = (setter: React.Dispatch<React.SetStateAction<Entry[]>>, entryId: string, name: string, value: string) => { markOutputChanged(); setter((items) => items.map((item) => item.id === entryId ? { ...item, details: { ...item.details, [name]: value } } : item)); };
  const addEntry = (setter: React.Dispatch<React.SetStateAction<Entry[]>>, kind: string, details: Details) => { markOutputChanged(); setter((items) => [...items, { id: `resume_evidence_${kind}_${crypto.randomUUID()}`, details }]); };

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
      setGeneratedVersionId(next.versions?.[0]?.id || null);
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
      loadedRef.current = true;
      setStatus('idle');
    } catch { setStatus('error'); setMessage('Your resume could not be loaded. Try again.'); }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);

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
    add(profileItem?.id || `resume_evidence_profile_${projectKey}`, 'profile', profile, [profile.fullName, profile.email, profile.phone, profile.targetRole]);
    if (profile.summary.trim()) add(summaryItem?.id || `resume_evidence_summary_${projectKey}`, 'summary', { summary: profile.summary }, [profile.summary]);
    if (skills.trim()) add(skillsItem?.id || `resume_evidence_skills_${projectKey}`, 'skills', { skills }, [skills]);
    experiences.forEach((item) => add(item.id, 'experience', item.details, [item.details.role, item.details.employer, item.details.dates, item.details.highlights]));
    projects.forEach((item) => add(item.id, item.evidenceType === 'projects' ? 'projects' : 'project', item.details, [item.details.name, item.details.role, item.details.link, item.details.highlights]));
    education.forEach((item) => add(item.id, 'education', item.details, [item.details.school, item.details.qualification, item.details.dates]));
    const representedIds = new Set([
      profileItem?.id,
      summaryItem?.id,
      skillsItem?.id,
      ...experiences.map((item) => item.id),
      ...projects.map((item) => item.id),
      ...education.map((item) => item.id),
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
    return { evidence, sections, template };
  }, [profile, skills, experiences, projects, education, template, projectId, payload]);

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
    const hasContent = Boolean(profile.summary.trim() || skills.trim() || experiences.some((item) => Object.values(item.details).some((value) => value.trim())) || projects.some((item) => Object.values(item.details).some((value) => value.trim())) || education.some((item) => Object.values(item.details).some((value) => value.trim())));
    if (!hasContent) items.push('At least one content section');
    if (!accuracyConfirmed) items.push('Truth confirmation');
    return items;
  }, [profile, skills, experiences, projects, education, accuracyConfirmed]);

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

  const generate = async () => {
    if (missing.length) return;
    setAction('generate'); setMessage('');
    if (!await saveDraft(true)) { setAction(null); return; }
    try {
      const pending = suggestions.filter((item) => item.decision === 'pending');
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
      setGeneratedVersionId(next.version?.id || next.id || 'latest');
      setSuggestions((items) => items.map((item) => item.decision === 'pending' ? { ...item, decision: 'rejected' } : item));
      setMessage('Your resume is ready. Preview it or download the PDF.');
    } catch { setMessage('Your resume could not be generated. Your information is safe—try again.'); }
    finally { setAction(null); }
  };

  const download = async () => {
    if (!generatedVersionId) return;
    setAction('download'); setMessage('');
    try {
      const response = await checkedFetch(`/v1/resume-versions/${generatedVersionId}/exports`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken(), 'Idempotency-Key': idem() }, body: JSON.stringify({ template }),
      });
      const next = await response.json() as { export?: { downloadUrl?: string } };
      if (!response.ok) throw new Error('download');
      const url = next.export?.downloadUrl;
      if (url) window.location.assign(url);
      else setMessage('Your PDF is ready in this private workspace.');
    } catch { setMessage('The PDF could not be prepared. Try again.'); }
    finally { setAction(null); }
  };

  if (status === 'loading') return <div className="workspace-shell"><p>Loading your resume…</p></div>;
  if (!payload) return <div className="workspace-shell"><p className="journey-error">{message}</p><button className="button button-primary" type="button" onClick={() => void load()}>Try again</button></div>;

  const templateOptions: Array<{ value: ResumeTemplate; name: string; use: string }> = [
    { value: 'modern', name: 'ATS Professional', use: 'Best default for most roles and applicant tracking systems.' },
    { value: 'contemporary-clean', name: 'Modern', use: 'A clean visual hierarchy for product, creative, and growth roles.' },
    { value: 'executive', name: 'Executive', use: 'Leadership emphasis for senior and management roles.' },
  ];

  return <div className="workspace-shell resume-guided-shell">
    <header className="resume-guided-header"><div><p className="eyebrow">Private Resume Builder</p><h1>{payload.project.title}</h1><p className="workspace-lede">Fill in your information once, choose a style, and generate a private PDF.</p></div><Link className="button button-secondary" href="/workspace/resumes">Back to resumes</Link></header>
    <div className="resume-guided-grid">
      <main className="workspace-main-column" inert={action !== null}>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>1</span><div><h2>Contact & target role</h2><p>Required information used at the top of your resume.</p></div></div>
          <div className="resume-field-grid"><label>Full name<input value={profile.fullName} onChange={(event) => updateProfile('fullName', event.target.value)} autoComplete="name" /></label><label>Email<input type="email" value={profile.email} onChange={(event) => updateProfile('email', event.target.value)} autoComplete="email" /></label><label>Phone<input value={profile.phone} onChange={(event) => updateProfile('phone', event.target.value)} autoComplete="tel" /></label><label>Target role<input value={profile.targetRole} onChange={(event) => updateProfile('targetRole', event.target.value)} /></label></div>
          <label>Professional summary<textarea rows={4} value={profile.summary} onChange={(event) => updateProfile('summary', event.target.value)} placeholder="A short overview of your experience and strengths." /></label>
        </section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>2</span><div><h2>Work experience</h2><p>Add your most relevant roles. You can skip this section.</p></div></div>
          {experiences.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Experience {index + 1}</h3><div className="resume-field-grid"><label>Job title<input value={entry.details.role || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'role', event.target.value)} /></label><label>Employer<input value={entry.details.employer || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'employer', event.target.value)} /></label><label>Dates<input value={entry.details.dates || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'dates', event.target.value)} placeholder="2022–Present" /></label></div><label>Highlights<textarea rows={4} value={entry.details.highlights || ''} onChange={(event) => updateEntry(setExperiences, entry.id, 'highlights', event.target.value)} /></label></div>)}
          <button className="button button-secondary" type="button" onClick={() => addEntry(setExperiences, 'experience', { role: '', employer: '', dates: '', highlights: '' })}>Add another experience</button>
        </section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>3</span><div><h2>Skills</h2><p>List skills that support your target role.</p></div></div><label>Skills<textarea rows={4} value={skills} onChange={(event) => { markOutputChanged(); setSkills(event.target.value); }} placeholder="Product strategy, user research, analytics" /></label></section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>4</span><div><h2>Projects</h2><p>Add selected work, portfolio projects, or independent projects. Optional.</p></div></div>
          {projects.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Project {index + 1}</h3><div className="resume-field-grid"><label>Project name<input value={entry.details.name || ''} onChange={(event) => updateEntry(setProjects, entry.id, 'name', event.target.value)} /></label><label>Your role<input value={entry.details.role || ''} onChange={(event) => updateEntry(setProjects, entry.id, 'role', event.target.value)} /></label><label>Link<input value={entry.details.link || ''} onChange={(event) => updateEntry(setProjects, entry.id, 'link', event.target.value)} /></label></div><label>Highlights<textarea rows={4} value={entry.details.highlights || ''} onChange={(event) => updateEntry(setProjects, entry.id, 'highlights', event.target.value)} /></label></div>)}
          <button className="button button-secondary" type="button" onClick={() => addEntry(setProjects, 'project', { name: '', role: '', link: '', highlights: '' })}>Add project</button>
        </section>
        <section className="journey-card resume-form-section"><div className="resume-section-heading"><span>5</span><div><h2>Education</h2><p>Add relevant education or credentials. Optional.</p></div></div>
          {education.map((entry, index) => <div className="resume-entry" key={entry.id}><h3>Education {index + 1}</h3><div className="resume-field-grid"><label>School or provider<input value={entry.details.school || ''} onChange={(event) => updateEntry(setEducation, entry.id, 'school', event.target.value)} /></label><label>Qualification<input value={entry.details.qualification || ''} onChange={(event) => updateEntry(setEducation, entry.id, 'qualification', event.target.value)} /></label><label>Dates<input value={entry.details.dates || ''} onChange={(event) => updateEntry(setEducation, entry.id, 'dates', event.target.value)} /></label></div></div>)}
          <button className="button button-secondary" type="button" onClick={() => addEntry(setEducation, 'education', { school: '', qualification: '', dates: '' })}>Add education</button>
        </section>
      </main>
      <aside className="workspace-side-column resume-build-panel">
        <section className="journey-card"><p className="eyebrow">Wording</p><h2>Choose your wording</h2><label className="resume-choice"><input aria-label="Keep my original wording" type="radio" name="wording" checked={wordingMode === 'original'} disabled={action !== null} onChange={() => setWordingMode('original')} /> <span><strong>Keep my original wording</strong><small>Generate without AI. You can edit any field first.</small></span></label><label className="resume-choice"><input aria-label="Improve my resume with AI" type="radio" name="wording" checked={wordingMode === 'ai'} disabled={action !== null} onChange={() => setWordingMode('ai')} /> <span><strong>Improve my resume with AI</strong><small>Optional. AI may improve clarity and ATS phrasing, but cannot add facts.</small></span></label>
          {wordingMode === 'ai' && <button className="button button-secondary" type="button" disabled={action !== null || !draft.evidence.some((item) => ['summary', 'experience', 'project', 'projects'].includes(item.evidenceType) && item.factText.trim())} onClick={() => void improve()}>{action === 'polish' ? 'Improving…' : 'Improve my wording'}</button>}
          {wordingMode === 'ai' && <p className="journey-note">Only your summary, experience highlights, and project text are sent to the configured AI provider. Contact details, skills, education, and unsupported legacy fields stay private. AI must not invent facts; review every change before using it.</p>}
          {suggestions.map((suggestion) => { const original = draft.evidence.find((item) => item.id === suggestion.evidenceIds[0])?.factText || ''; return <article className="resume-wording-review" key={suggestion.id}><div><strong>Original</strong><p>{original}</p></div><div><strong>AI option</strong><SafeStructuredText value={suggestion.suggestionText} /></div><div className="button-row"><button className="button button-secondary" type="button" disabled={action !== null} onClick={() => void decideSuggestion(suggestion, 'rejected')}>Use original</button><button className="button button-primary" type="button" disabled={action !== null} onClick={() => void decideSuggestion(suggestion, 'accepted')}>Use AI wording</button></div></article>; })}
        </section>
        <fieldset className="journey-card resume-template-picker" disabled={action !== null}><legend>Resume templates</legend>{templateOptions.map((option) => <label className={`resume-template-card${template === option.value ? ' is-selected' : ''}`} key={option.value}><input type="radio" name="template" value={option.value} checked={template === option.value} onChange={() => { markOutputChanged(); setTemplate(option.value); }} /><span><strong>{option.name}</strong><small>{option.use}</small><em>Preview: {option.name}</em></span></label>)}<details><summary>More templates</summary><div className="resume-more-templates">{RESUME_TEMPLATE_OPTIONS.filter((item) => !templateOptions.some((option) => option.value === item.key)).map((item) => <label key={item.key}><input type="radio" name="template" checked={template === item.key} onChange={() => { markOutputChanged(); setTemplate(item.key); }} /> {item.name}</label>)}</div></details></fieldset>
        <section className="journey-card resume-generate-card"><label className="resume-truth"><input type="checkbox" checked={accuracyConfirmed} disabled={action !== null} onChange={(event) => setAccuracyConfirmed(event.target.checked)} /> <span>I confirm the information in this resume is accurate and mine to use.</span></label>{missing.length > 0 && <div className="resume-missing" role="status"><p>Add your full name, contact details, target role, and at least one resume section. Then confirm the information once.</p><strong>To generate, add:</strong><ul>{missing.map((item) => <li key={item}>{item}</li>)}</ul></div>}<button className="button button-primary resume-primary-action" type="button" disabled={missing.length > 0 || action !== null} onClick={() => void generate()}>{action === 'generate' ? 'Generating…' : 'Generate my resume'}</button><div className="button-row"><button className="button button-secondary" type="button" disabled={!generatedVersionId || action !== null} onClick={() => setMessage('Your generated resume is ready to preview in the downloaded PDF.')}>Preview resume</button><button className="button button-secondary" type="button" disabled={!generatedVersionId || action !== null} onClick={() => void download()}>{action === 'download' ? 'Preparing PDF…' : 'Download PDF'}</button></div>{returnTo && generatedVersionId && <Link className="button button-primary" href={returnTo}>Continue to Cover Letter</Link>}<p className={`resume-save-state resume-save-${status}`} aria-live="polite">{status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : 'Changes save automatically'}</p>{message && <p className={status === 'error' ? 'journey-error' : 'journey-note'} role="status">{message}</p>}</section>
      </aside>
    </div>
  </div>;
}
