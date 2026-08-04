'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { journeyErrorMessage } from '@/lib/journey-error-copy';
import { normalizeResumeTemplate, RESUME_TEMPLATE_OPTIONS, type ResumeTemplate } from '@/lib/resume-templates';

type ApiError = Error & { code?: string; status?: number };
type Project = { id: string; title: string; template: ResumeTemplate; status: string; version: number; updatedAt: string };
type Candidate = { id: string; factText: string; confirmedAt?: string };
type Target = { targetId: string; targetType: 'career' | 'job'; roleTitle: string; companyName?: string | null };
type Evidence = { id: string; evidenceType: string; factText: string; sourceType: string; userAsserted: boolean; confirmed: boolean; version?: number; etag?: string };
type Section = { id: string; sectionType: string; evidenceIds: string[]; position: number };
type Suggestion = { id: string; suggestionText: string; evidenceIds: string[]; decision: string; version: number; etag: string };
type Version = { id: string; version: number; createdAt: string };
type ExportItem = { id: string; versionId: string; status: string; objectDeleteAt: string; createdAt: string };
type ProjectPayload = { etag?: string; project: Project; evidence: Evidence[]; sections: Section[]; suggestions: Suggestion[]; versions: Version[]; exports: ExportItem[] };
type WritableEvidence = Pick<Evidence, 'id' | 'evidenceType' | 'factText' | 'sourceType' | 'userAsserted' | 'confirmed'>;
type ResumeDraftPayload = { evidence: WritableEvidence[]; sections: Section[]; template: ResumeTemplate };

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
const evidenceId = () => `resume_evidence_${crypto.randomUUID().replaceAll('-', '')}`;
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
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => { void api<{ projects: Project[] }>('/v1/resume-projects').then((value) => setProjects(value.projects)).catch(setError); }, []);
  if (error && !projects) return <main id="main" className="resume-shell"><ResumeError error={error} returnTo="/workspace/resumes" /></main>;
  if (!projects) return <main id="main" className="resume-shell"><p role="status">Loading private resume projects…</p></main>;
  return <main id="main" className="resume-shell"><header className="resume-hero"><div><span className="growth-eyebrow">Private workspace</span><h1>Resume Builder</h1><p>Build from confirmed facts, decide every suggestion, preserve versions, and export a private PDF.</p></div><Link className="btn btn-primary" href="/workspace/resumes/new">New resume</Link></header><div className="resume-trust"><strong>Evidence-first</strong><span>No upload or parsing is added here.</span><span>Private drafts expire after 30 days.</span></div>{projects.length ? <section className="resume-grid" aria-label="Resume projects">{projects.map((project) => <article className="resume-card" key={project.id}><span>{project.status} · Version {project.version}</span><h2>{project.title}</h2><p>Updated {project.updatedAt.slice(0, 10)}</p><Link className="btn btn-secondary" href={`/workspace/resumes/${project.id}?template=${project.template}`}>Continue editing</Link></article>)}</section> : <section className="resume-state"><h2>No private resumes yet.</h2><p>Start from zero or explicitly copy facts you already confirmed in ATS Resume Checker.</p><Link className="btn btn-primary" href="/workspace/resumes/new">Create a resume</Link></section>}</main>;
}

export function NewResumeProject() {
  const searchParams = useSearchParams();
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
      location.assign(`/workspace/resumes/${value.project.id}?template=${selectedTemplate}`);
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
  if (authError) return <main id="main" className="resume-shell"><ResumeError error={authError} returnTo={`/workspace/resumes/new?template=${selectedTemplate}`} /></main>;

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
  const requestedTemplate = searchParams.get('template');
  const [selectedTemplate, setSelectedTemplate] = useState<ResumeTemplate>(() => normalizeTemplate(requestedTemplate));
  const [data, setData] = useState<ProjectPayload | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [sectionType, setSectionType] = useState('experience');
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState('Saved');
  const [error, setError] = useState<ApiError | null>(null);
  const templateDirty = useRef(false);
  const load = useCallback(async () => {
    try { const value = await api<ProjectPayload>(`/v1/resume-projects/${encodeURIComponent(projectId)}`); setData(value); setEvidence(value.evidence); setSelectedTemplate((current) => templateAfterProjectReload(value.project.template || null, current, templateDirty.current)); }
    catch (caught) { setError(caught as ApiError); }
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);
  const unconfirmed = useMemo(() => evidence.filter((item) => item.userAsserted && !item.confirmed).length, [evidence]);
  const pendingSuggestions = useMemo(() => data?.suggestions.filter((item) => item.decision === 'pending').length || 0, [data]);
  function addFact() { setEvidence((current) => [...current, { id: evidenceId(), evidenceType: sectionType, factText: '', sourceType: 'user_asserted', userAsserted: true, confirmed: false }]); setState('Unsaved changes'); }
  async function saveDraft() {
    if (!data) return; setSaving(true); setError(null); setState('Saving…');
    const draft = serializeResumeDraft(evidence, projectId, selectedTemplate);
    try {
      const saved = await api<{ etag?: string }>(`/v1/resume-projects/${encodeURIComponent(projectId)}/drafts`, { method: 'POST', headers: { 'Idempotency-Key': requestKey(), 'If-Match': data.etag || `"${data.project.version}"` }, body: JSON.stringify(draft) });
      if (saved.etag) setData((current) => current ? { ...current, etag: saved.etag } : current);
      templateDirty.current = false;
      await load(); setState('Saved');
    } catch (caught) { setError(caught as ApiError); setState('Not saved'); } finally { setSaving(false); }
  }
  async function confirmEvidence(item: Evidence) {
    if (!item.etag) return;
    setSaving(true); setError(null);
    try {
      await api(`/v1/resume-evidence/${encodeURIComponent(item.id)}`, { method: 'PATCH', headers: { 'Idempotency-Key': requestKey(), 'If-Match': item.etag }, body: JSON.stringify({ confirmed: true }) });
      await load(); setState('Fact confirmed');
    } catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function decide(suggestion: Suggestion, decision: 'accepted' | 'rejected') {
    try { await api(`/v1/resume-suggestions/${encodeURIComponent(suggestion.id)}`, { method: 'PATCH', headers: { 'Idempotency-Key': requestKey(), 'If-Match': suggestion.etag }, body: JSON.stringify({ decision }) }); await load(); }
    catch (caught) { setError(caught as ApiError); }
  }
  async function createVersion() {
    if (!data || unconfirmed || pendingSuggestions) return; setSaving(true); setError(null);
    try { await api(`/v1/resume-projects/${encodeURIComponent(projectId)}/versions`, { method: 'POST', headers: { 'Idempotency-Key': requestKey(), 'If-Match': data.etag || `"${data.project.version}"` }, body: '{}' }); await load(); setState('Version created'); }
    catch (caught) { setError(caught as ApiError); } finally { setSaving(false); }
  }
  async function exportPdf() {
    const latest = data?.versions[0]; if (!latest) return; setSaving(true); setError(null);
    try {
      const result = await api<{ export: { downloadUrl: string } }>(`/v1/resume-versions/${encodeURIComponent(latest.id)}/exports`, { method: 'POST', headers: { 'Idempotency-Key': requestKey() }, body: JSON.stringify({ template: normalizeTemplate(selectedTemplate) }) });
      location.assign(result.export.downloadUrl);
    } catch (caught) { setError(caught as ApiError); setSaving(false); }
  }
  async function remove() {
    if (!confirm('Delete this private resume project and revoke its downloads?')) return;
    try { await api(`/v1/resume-projects/${encodeURIComponent(projectId)}`, { method: 'DELETE', headers: { 'Idempotency-Key': requestKey() }, body: '{}' }); location.assign('/workspace/resumes'); }
    catch (caught) { setError(caught as ApiError); }
  }
  if (error && !data) return <main id="main" className="resume-shell"><ResumeError error={error} returnTo={`/workspace/resumes/${projectId}`} /></main>;
  if (!data) return <main id="main" className="resume-shell"><p role="status">Loading private resume…</p></main>;
  return <main id="main" className="resume-shell"><header className="resume-editor-head"><div><Link className="growth-back" href="/workspace/resumes">← My resumes</Link><span className="growth-eyebrow">Private · evidence-first</span><h1>{data.project.title}</h1></div><strong className="resume-save-state" role="status">{state}</strong></header>{error && <p className="growth-inline-error" role="alert">{error.message}</p>}<div className="resume-editor-grid"><section className="resume-writing"><div className="resume-section-head"><div><h2>Your facts</h2><p>Add only facts you can stand behind. The system does not verify user-entered claims.</p></div><label>Section<select value={sectionType} onChange={(event) => setSectionType(event.target.value)}><option value="summary">Summary</option><option value="experience">Experience</option><option value="education">Education</option><option value="skills">Skills</option><option value="projects">Projects</option></select></label></div>{evidence.map((item, index) => <article className="resume-fact" key={item.id}><label>{item.evidenceType.replaceAll('_', ' ')} fact<textarea maxLength={4000} value={item.factText} onChange={(event) => { const factText = event.target.value; setEvidence((current) => current.map((candidate, i) => i === index ? markResumeEvidenceDirty(candidate, factText) : candidate)); setState('Unsaved changes'); }} /></label>{item.userAsserted && (item.confirmed ? <p className="resume-confirm-message">Confirmed fact.</p> : item.etag ? <button className="btn btn-secondary" disabled={saving} onClick={() => void confirmEvidence(item)}>Confirm this saved fact</button> : <p className="resume-confirm-message">Save this draft before confirming the fact.</p>)}<button className="resume-remove" onClick={() => { setEvidence((current) => current.filter((_, i) => i !== index)); setState('Unsaved changes'); }}>Remove fact</button></article>)}<button className="btn btn-secondary" onClick={addFact}>Add {sectionType} fact</button><div className="resume-actions"><button className="btn btn-primary" disabled={saving} onClick={() => void saveDraft()}>Save draft</button><button className="btn btn-secondary" disabled={saving || Boolean(unconfirmed) || Boolean(pendingSuggestions) || !evidence.length} onClick={() => void createVersion()}>Create version</button><label>PDF layout<select aria-label="PDF layout" disabled={saving} value={selectedTemplate} onChange={(event) => { templateDirty.current = true; setSelectedTemplate(normalizeTemplate(event.target.value)); setState('Unsaved changes'); }}>{RESUME_TEMPLATE_OPTIONS.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}</select></label><button className="btn btn-secondary" disabled={saving || !data.versions.length} onClick={() => void exportPdf()}>Export latest PDF</button></div>{unconfirmed > 0 && <p className="resume-warning" role="status">Confirm {unconfirmed} user-entered {unconfirmed === 1 ? 'fact' : 'facts'} before creating a version.</p>}</section><aside className="resume-sidebar"><section><h2>Suggestions</h2><p>Every suggestion shows its evidence link. You decide before it can enter a version.</p>{data.suggestions.length ? data.suggestions.map((item) => <article className="resume-suggestion" key={item.id}><p>{item.suggestionText}</p><small>Evidence: {item.evidenceIds.join(', ') || 'None'}</small><strong>{item.decision}</strong>{item.decision === 'pending' && <div><button onClick={() => void decide(item, 'accepted')}>Accept</button><button onClick={() => void decide(item, 'rejected')}>Reject</button></div>}</article>) : <p>No suggestions yet. Save a draft to create evidence-backed wording candidates.</p>}</section><section><h2>Versions</h2><ol>{data.versions.map((item) => <li key={item.id}>Version {item.version} · {item.createdAt.slice(0, 10)}</li>)}</ol></section><section><h2>Private retention</h2><p>Project data: 30 days. Export objects: 7 days. Download handles: 15 minutes.</p><button className="practice-danger" onClick={() => void remove()}>Delete project</button></section></aside></div></main>;
}
