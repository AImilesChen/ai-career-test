'use client';
import { rememberTool } from './ResumeAfterActivation';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { journeyErrorMessage } from '@/lib/journey-error-copy';

type ApiError = Error & { code?: string; status?: number };
type Project = { id: string; title: string; tone: string; lengthCode: string; status: string; version: number; updatedAt: string; resumeTitle?: string | null; resumeVersion?: number | null; roleTitle?: string | null; companyName?: string | null };
type Evidence = { id: string; factText: string; evidenceType?: string; confirmed: boolean };
type ResumeVersion = { id: string; title: string; version: number; evidence: Evidence[] };
type Target = { targetId: string; roleTitle: string; companyName?: string | null; version: number };
type Section = { id: string; position: number; sectionText: string; evidenceIds: string[]; decision: 'pending' | 'accepted' | 'rejected'; version: number };
type Suggestion = { id: string; sectionId: string; suggestionText: string; evidenceIds: string[]; decision: 'pending' | 'accepted' | 'rejected'; version: number; etag: string };
type ProjectData = { etag?: string; project: Project; target: { id: string; roleTitle: string; companyName?: string | null }; evidence: Evidence[]; sections: Section[]; suggestions: Suggestion[]; versions: Array<{ id: string; version: number; createdAt: string }>; exports: Array<{ id: string; versionId: string; status: string; objectDeleteAt: string }> };

const requestKey = () => crypto.randomUUID();
function csrfToken(): string {
  const entry = document.cookie.split(';').map((item) => item.trim()).find((item) => item.startsWith('__aict_csrf='));
  return entry ? decodeURIComponent(entry.slice('__aict_csrf='.length)) : '';
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  const csrf = !['GET', 'HEAD', 'OPTIONS'].includes(method) ? csrfToken() : '';
  const response = await fetch(path, { credentials: 'same-origin', ...init, headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...init?.headers } });
  const payload = await response.json().catch(() => ({})) as { error?: { code?: string; message?: string }; etag?: string };
  if (!response.ok) throw Object.assign(new Error(payload.error?.message || 'Cover Letter request failed.'), { code: payload.error?.code, status: response.status });
  const etag = response.headers.get('etag'); if (etag) payload.etag = etag;
  return payload as T;
}
function ErrorState({ error, returnTo, onRetry }: { error: ApiError; returnTo: string; onRetry?: () => void }) {
  if (error.code === 'AUTH_REQUIRED') return <section className="resume-state" role="alert"><h1>Sign in to use private Cover Letters.</h1><p>Your resume facts, job description, drafts, and exports stay private to your account.</p><Link className="btn btn-primary" href={`/v1/auth/google/start?return_to=${encodeURIComponent(returnTo)}`}>Sign in with Google</Link></section>;
  if (error.code === 'ACTIVE_PLAN_REQUIRED') return <section className="resume-state"><h1>Activate your included plan</h1><p>Start your plan to use this tool. No additional payment is required.</p><Link className="btn btn-primary" href="/growth" onClick={() => rememberTool(returnTo)}>Open Career Growth</Link></section>;
  if (error.code === 'FEATURE_NOT_INCLUDED') return <section className="resume-state"><h1>Resume Direction Pack required</h1><Link className="btn btn-primary" href="/pricing">View plans</Link></section>;
  return <section className="resume-state" role="alert"><h1>Cover Letters are unavailable.</h1><p>{journeyErrorMessage(error, 'Cover Letters could not be loaded.')}</p><div className="resume-actions">{onRetry ? <button className="btn btn-primary" type="button" onClick={onRetry}>Retry loading Cover Letters</button> : null}<Link className="btn btn-secondary" href="/workspace">Back to workspace</Link></div></section>;
}

export function CoverLetterProjectList() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [options, setOptions] = useState<{ resumeVersions: ResumeVersion[]; targets: Target[] } | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const value = await api<{ projects: Project[] }>('/v1/cover-letter-projects');
      const sourceOptions = value.projects.length
        ? null
        : await api<{ resumeVersions: ResumeVersion[]; targets: Target[] }>('/v1/cover-letter-projects?include=options');
      setOptions(sourceOptions);
      setProjects(value.projects);
    } catch (caught) { setError(caught as ApiError); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (error && !projects) return <main id="main" className="resume-shell"><ErrorState error={error} returnTo="/workspace/cover-letters" onRetry={() => void load()} /></main>;
  if (!projects || (!projects.length && !options)) return <main id="main" className="resume-shell"><p role="status">Loading private cover letters and source readiness…</p></main>;
  const resumeVersion = options?.resumeVersions[0];
  const eligibleResume = options?.resumeVersions.find((item) => item.evidence.length >= 2);
  const target = options?.targets[0];
  const hasResume = Boolean(resumeVersion);
  const hasFacts = Boolean(eligibleResume);
  const hasTarget = Boolean(target);
  const readyCount = Number(hasResume) + Number(hasFacts) + Number(hasTarget);
  const ready = readyCount === 3;
  const missingCount = 3 - readyCount;
  const resumeReturn = '/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew';
  const jobReturn = '/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew';
  return (
    <main id="main" className="resume-shell cover-letter-list-shell">
      <header className="resume-hero">
        <div>
          <p className="eyebrow">Private workspace</p>
          <h1>Cover Letters</h1>
          <p>Create a role-specific cover letter from the resume facts you approve and a saved job description.</p>
        </div>
        {projects.length ? <Link className="btn btn-primary" href="/workspace/cover-letters/new">New cover letter</Link> : null}
      </header>
      <div className="resume-trust cover-letter-trust" aria-label="Cover letter privacy">
        <span><strong>Confirmed facts only</strong></span>
        <span><strong>Private sources</strong></span>
        <span><strong>Never sent automatically</strong>Nothing is sent to employers automatically.</span>
      </div>
      {projects.length ? (
        <section className="resume-grid" aria-label="Cover letter projects">
          {projects.map((project) => (
            <article className="resume-card cover-letter-project-card" key={project.id} aria-labelledby={`cover-letter-${project.id}`}>
              <span>{project.status}</span>
              <h2 id={`cover-letter-${project.id}`}>{project.title}</h2>
              {project.roleTitle ? <p className="cover-letter-project-role">{project.roleTitle}{project.companyName ? ` at ${project.companyName}` : ''}</p> : null}
              {project.resumeTitle && project.resumeVersion ? <p>{project.resumeTitle} · version {project.resumeVersion}</p> : null}
              <small>Updated {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(project.updatedAt))}</small>
              <Link className="btn btn-secondary" href={`/workspace/cover-letters/${project.id}`}>Continue editing</Link>
            </article>
          ))}
        </section>
      ) : (
        <>
        <section className="resume-panel cover-letter-empty-layout" role="status" aria-labelledby="cover-letters-empty-title">
          <div className="cover-letter-empty-main">
            <p className="eyebrow">Start with trusted sources</p>
            <h2 id="cover-letters-empty-title">No cover letters yet</h2>
            <p>Select a saved resume and target job. Your private draft will use only the facts you have confirmed.</p>
          </div>
          <aside id="cover-letter-readiness" className="cover-letter-empty-requirements" aria-labelledby="cover-letter-requirements-title">
            <div className="cover-letter-readiness-title">
              <div><p className="eyebrow">Readiness check</p><h3 id="cover-letter-requirements-title">Your sources</h3></div>
              <strong>{ready ? 'Ready to create' : `${readyCount} of 3 requirements ready`}</strong>
            </div>
            <ul>
              <li className={hasResume ? 'is-ready' : 'is-required'}><span aria-hidden="true">{hasResume ? '✓' : '01'}</span><div><strong>Saved resume version</strong><small>{resumeVersion ? `${resumeVersion.title} · version ${resumeVersion.version}` : 'Create and save a resume version.'}</small><Link href={resumeReturn}>{hasResume ? 'Review resume' : 'Create a resume version'}</Link></div></li>
              <li className={hasFacts ? 'is-ready' : 'is-required'}><span aria-hidden="true">{hasFacts ? '✓' : '02'}</span><div><strong>At least 2 confirmed facts</strong><small>{eligibleResume ? `${eligibleResume.evidence.length} confirmed facts` : 'Confirm at least two truthful facts for your draft.'}</small><Link href={resumeReturn}>{hasFacts ? 'Review facts' : 'Confirm resume facts'}</Link></div></li>
              <li className={hasTarget ? 'is-ready' : 'is-required'}><span aria-hidden="true">{hasTarget ? '✓' : '03'}</span><div><strong>Saved job with full description</strong><small>{target ? `${target.roleTitle}${target.companyName ? ` at ${target.companyName}` : ''}` : 'Save the role, company, and full job description.'}</small><Link href={jobReturn}>{hasTarget ? 'Review saved job' : 'Save a target job'}</Link></div></li>
            </ul>
          </aside>
          <div className="cover-letter-empty-action">
            <Link className="btn btn-primary" href={ready ? '/workspace/cover-letters/new' : '#cover-letter-readiness'}>{ready ? 'Create a cover letter' : 'Complete your sources'}</Link>
            <small>{ready ? 'You’ll choose the resume version and target job before creation begins.' : `${missingCount} requirement${missingCount === 1 ? '' : 's'} still need attention.`}</small>
          </div>
        </section>
        <section className="cover-letter-empty-details" aria-label="Cover letter creation details">
          <section className="cover-letter-process" aria-label="How cover letters are created">
            <p className="eyebrow">What happens next</p>
            <ol>
              <li><span>01</span><div><strong>Select sources</strong><p>Choose the resume version and saved job you want to use.</p></div></li>
              <li><span>02</span><div><strong>Create a grounded draft</strong><p>Every paragraph uses confirmed facts and the job description—nothing invented.</p></div></li>
              <li><span>03</span><div><strong>Review and export</strong><p>Edit every paragraph before saving or exporting your version.</p></div></li>
            </ol>
          </section>
          <section className="cover-letter-outline" aria-label="Cover letter outline">
            <p className="eyebrow">Your editable draft</p>
            <h3>What you will get</h3>
            <ul><li><strong>Opening</strong><span>Role and direction</span></li><li><strong>Relevant evidence</strong><span>Facts you approved</span></li><li><strong>Role fit</strong><span>Evidence matched to the job</span></li><li><strong>Closing</strong><span>A reviewable final paragraph</span></li></ul>
            <small>Every section remains editable before export.</small>
          </section>
        </section>
        </>
      )}
    </main>
  );
}

export function NewCoverLetterProject() {
  const [options, setOptions] = useState<{ resumeVersions: ResumeVersion[]; targets: Target[] } | null>(null); const [error, setError] = useState<ApiError | null>(null); const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('My cover letter'); const [resumeVersionId, setResumeVersionId] = useState(''); const [targetId, setTargetId] = useState(''); const [selected, setSelected] = useState<string[]>([]); const [tone, setTone] = useState('professional'); const [lengthCode, setLengthCode] = useState('standard');
  const load = useCallback(async () => { setError(null); try { const value = await api<{ resumeVersions: ResumeVersion[]; targets: Target[] }>('/v1/cover-letter-projects?include=options'); setOptions(value); setResumeVersionId(value.resumeVersions.find((item) => item.evidence.length >= 2)?.id || ''); const wanted = new URLSearchParams(location.search).get('target'); setTargetId(value.targets.find(t => t.targetId === wanted)?.targetId || value.targets[0]?.targetId || ''); } catch (caught) { setError(caught as ApiError); } }, []);
  useEffect(() => { void load(); }, [load]);
  const resume = options?.resumeVersions.find((item) => item.id === resumeVersionId); const evidence = resume?.evidence || [];
  useEffect(() => { setSelected([]); }, [resumeVersionId]);
  async function submit(event: FormEvent) { event.preventDefault(); if (selected.length < 2 || selected.length > 3) return; setSaving(true); setError(null); try { const result = await api<{ project: Project }>('/v1/cover-letter-projects', { method: 'POST', headers: { 'Idempotency-Key': requestKey() }, body: JSON.stringify({ title, resumeVersionId, targetId, evidenceIds: selected, tone, lengthCode }) }); location.assign(`/workspace/cover-letters/${result.project.id}`); } catch (caught) { setError(caught as ApiError); setSaving(false); } }
  if (error && !options) return <main id="main" className="resume-shell"><ErrorState error={error} returnTo={'/workspace/cover-letters/new' + (new URLSearchParams(location.search).has('target') ? '?target=' + encodeURIComponent(new URLSearchParams(location.search).get('target') || '') : '')} onRetry={() => void load()} /></main>;
  if (!options) return <main id="main" className="resume-shell"><p role="status">Loading confirmed facts and target jobs…</p></main>;
  const eligibleResumes = options.resumeVersions.filter((item) => item.evidence.length >= 2);
  const hasResume = eligibleResumes.length > 0;
  const hasTarget = options.targets.length > 0;
  const ready = hasResume && hasTarget;
  const readyCount = Number(hasResume) + Number(hasTarget);
  const selectedResume = eligibleResumes.find((item) => item.id === resumeVersionId) || eligibleResumes[0];
  const selectedTarget = options.targets.find((item) => item.targetId === targetId) || options.targets[0];
  const pageTitle = ready
    ? 'Your sources are ready.'
    : hasResume
      ? 'One step left: add a target job.'
      : hasTarget
        ? 'One step left: prepare your resume facts.'
        : 'Prepare your resume facts and target job.';
  const blockedReason = !hasResume && !hasTarget
    ? 'Prepare your resume facts and add one target job to continue.'
    : !hasResume
      ? 'Prepare a saved resume version with at least two confirmed facts to continue.'
      : 'Add one target job with its full description to continue.';
  return <main id="main" className="resume-shell cover-letter-create-shell"><section className="resume-panel cover-letter-create-panel"><p className="eyebrow">New private cover letter</p><h1>{pageTitle}</h1><p>{ready ? 'Confirm the selected sources, choose 2–3 facts, then create your private cover letter.' : hasResume ? 'Your resume facts are ready. Add a target job to continue.' : hasTarget ? 'Your target job is ready. Prepare your resume facts to continue.' : 'Prepare your resume facts and add a target job to continue.'}</p>{error && <div className="resume-alert resume-alert-error" role="alert">{error.message}</div>}{!ready ? <>
        <section className="cover-letter-readiness" role="status" aria-label="Cover letter requirements">
          <div className="cover-letter-readiness-head"><span className="status-chip">{readyCount} of 2 requirements ready</span><p>{hasResume ? 'Add a target job, then return here to create your cover letter.' : hasTarget ? 'Prepare your resume facts, then return here to create your cover letter.' : 'Complete both requirements below to create your cover letter.'}</p></div>
          <div className={`cover-letter-readiness-grid${hasResume && !hasTarget ? ' is-resume-ready' : ''}`}>
            <article className={hasResume ? 'is-ready' : 'is-required'} aria-label={`Resume facts ${hasResume ? 'ready' : 'required'}`}>
              <div className="cover-letter-prerequisite-heading"><strong>Resume facts</strong><span className="cover-letter-prerequisite-status">{hasResume ? 'Ready' : 'Required'}</span></div>
              <p>{hasResume && selectedResume ? `${selectedResume.title} · version ${selectedResume.version}` : 'Prepare a saved resume version with at least two confirmed facts.'}</p>
              {!hasResume && !hasTarget && <Link className="btn btn-secondary cover-letter-prerequisite-action" href="/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew">Prepare resume facts</Link>}
            </article>
            <article className={hasTarget ? 'is-ready' : 'is-required'} aria-label={`Target job ${hasTarget ? 'ready' : 'required'}`}>
              <div className="cover-letter-prerequisite-heading"><strong>Target job</strong><span className="cover-letter-prerequisite-status">{hasTarget ? 'Ready' : 'Required'}</span></div>
              <p>{hasTarget && selectedTarget ? `${selectedTarget.roleTitle}${selectedTarget.companyName ? ` at ${selectedTarget.companyName}` : ''}` : 'Add the job title, company, and full job description.'}</p>
              {!hasTarget && !hasResume && <><Link className="btn btn-primary cover-letter-prerequisite-action" href="/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew">Add target job</Link><small>After saving a job, use Continue to Cover Letter to return here.</small></>}
            </article>
          </div>
        </section>
        <section className="cover-letter-output" aria-labelledby="cover-letter-output-heading"><h2 id="cover-letter-output-heading">What you will get</h2><p>Resume facts provide the evidence. The job description provides the role context.</p><ul><li>Role-specific opening</li><li>Evidence-backed body paragraphs</li><li>Editable draft with private PDF export</li></ul></section>
        <div className="cover-letter-create-action">{hasResume && !hasTarget ? <Link className="btn btn-primary" href="/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew">Add target job</Link> : hasTarget && !hasResume ? <Link className="btn btn-primary" href="/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew">Prepare resume facts</Link> : null}<p role="status">{hasResume && !hasTarget ? 'Add and save a target job. You’ll return here to create your cover letter.' : hasTarget && !hasResume ? 'Prepare and save your resume facts. You’ll return here to create your cover letter.' : blockedReason}</p><small>Private—nothing is sent to an employer until you choose to use it.</small></div>
      </> : <><section className="cover-letter-selected-sources" aria-label="Selected sources"><div><span>Resume facts</span><strong>{selectedResume?.title} · version {selectedResume?.version}</strong></div><div><span>Target job</span><strong>{selectedTarget?.roleTitle}{selectedTarget?.companyName ? ` at ${selectedTarget.companyName}` : ''}</strong></div></section><form className="resume-form" onSubmit={submit}><label>Project title<input value={title} maxLength={160} required onChange={(event) => setTitle(event.target.value)} /></label><label>Confirmed resume version<select value={resumeVersionId} required onChange={(event) => setResumeVersionId(event.target.value)}>{options.resumeVersions.filter((item) => item.evidence.length >= 2).map((item) => <option key={item.id} value={item.id}>{item.title} · version {item.version}</option>)}</select></label><fieldset><legend>Select 2–3 confirmed facts</legend>{evidence.map((item) => <label className="resume-confirm" key={item.id}><input type="checkbox" checked={selected.includes(item.id)} onChange={() => setSelected((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : current.length < 3 ? [...current, item.id] : current)} /> <span>{item.factText}</span></label>)}<small>{selected.length}/3 selected; minimum 2.</small></fieldset><label>Target job with JD<select value={targetId} required onChange={(event) => setTargetId(event.target.value)}>{options.targets.map((item) => <option key={item.targetId} value={item.targetId}>{item.roleTitle}{item.companyName ? ` · ${item.companyName}` : ''}</option>)}</select></label><div className="resume-targets"><label>Tone<select value={tone} onChange={(event) => setTone(event.target.value)}><option value="professional">Professional</option><option value="concise">Concise</option><option value="warm">Warm</option></select></label><label>Length<select value={lengthCode} onChange={(event) => setLengthCode(event.target.value)}><option value="standard">Standard</option><option value="short">Short</option></select></label></div><div className="resume-alert"><strong>Privacy boundary</strong><span>Generation runs locally from confirmed facts. Resume and JD text are not sent to external AI, logs, analytics, URLs, or email services.</span></div><div className="resume-actions"><button className="btn btn-primary" disabled={saving || selected.length < 2 || selected.length > 3}>{saving ? 'Creating…' : 'Create private cover letter'}</button><Link className="btn btn-secondary" href="/workspace/cover-letters">Cancel</Link></div></form></>}</section></main>;
}

export function CoverLetterEditor({ projectId }: { projectId: string }) {
  const [data, setData] = useState<ProjectData | null>(null); const [sections, setSections] = useState<Section[]>([]); const [error, setError] = useState<ApiError | null>(null); const [busy, setBusy] = useState(false); const [state, setState] = useState('Private draft');
  const load = useCallback(async () => { const value = await api<ProjectData>(`/v1/cover-letter-projects/${encodeURIComponent(projectId)}`); setData(value); setSections(value.sections); }, [projectId]);
  useEffect(() => { void load().catch(setError); }, [load]);
  const evidenceById = useMemo(() => new Map((data?.evidence || []).map((item) => [item.id, item.factText])), [data]);
  async function mutate(path: string, body: unknown, etag?: string) { const result = await api<{ etag?: string }>(path, { method: 'POST', headers: { 'Idempotency-Key': requestKey(), ...(etag ? { 'If-Match': etag } : {}) }, body: JSON.stringify(body) }); if (result.etag) setData((current) => current ? { ...current, etag: result.etag } : current); await load(); }
  async function generate() { if (!data) return; setBusy(true); setError(null); try { await mutate(`/v1/cover-letter-projects/${encodeURIComponent(projectId)}/drafts`, { action: 'generate' }, data.etag || `"${data.project.version}"`); setState('Draft generated'); } catch (caught) { setError(caught as ApiError); } finally { setBusy(false); } }
  async function save() { if (!data) return; setBusy(true); setError(null); try { await mutate(`/v1/cover-letter-projects/${encodeURIComponent(projectId)}/drafts`, { action: 'save', sections: sections.map((item, position) => ({ id: item.id, position, sectionText: item.sectionText, evidenceIds: item.evidenceIds })) }, data.etag || `"${data.project.version}"`); setState('Edits saved; review reset'); } catch (caught) { setError(caught as ApiError); } finally { setBusy(false); } }
  async function decide(item: Suggestion, decision: 'accepted' | 'rejected') { setBusy(true); setError(null); try { await api(`/v1/cover-letter-suggestions/${encodeURIComponent(item.id)}`, { method: 'PATCH', headers: { 'Idempotency-Key': requestKey(), 'If-Match': item.etag }, body: JSON.stringify({ decision }) }); await load(); setState(`Paragraph ${decision}`); } catch (caught) { setError(caught as ApiError); } finally { setBusy(false); } }
  async function version() { if (!data) return; setBusy(true); setError(null); try { await mutate(`/v1/cover-letter-projects/${encodeURIComponent(projectId)}/versions`, {}, data.etag || `"${data.project.version}"`); setState('Immutable version created'); } catch (caught) { setError(caught as ApiError); } finally { setBusy(false); } }
  async function exportPdf() { const latest = data?.versions[0]; if (!latest) return; setBusy(true); setError(null); try { const result = await api<{ export: { downloadUrl: string } }>(`/v1/cover-letter-versions/${encodeURIComponent(latest.id)}/exports`, { method: 'POST', headers: { 'Idempotency-Key': requestKey() }, body: JSON.stringify({ template: 'classic' }) }); location.assign(result.export.downloadUrl); } catch (caught) { setError(caught as ApiError); setBusy(false); } }
  async function remove() { if (!confirm('Delete this private cover letter and revoke its downloads?')) return; try { await api(`/v1/cover-letter-projects/${encodeURIComponent(projectId)}`, { method: 'DELETE', headers: { 'Idempotency-Key': requestKey() }, body: '{}' }); location.assign('/workspace/cover-letters'); } catch (caught) { setError(caught as ApiError); } }
  if (error && !data) return <main id="main" className="resume-shell"><ErrorState error={error} returnTo={`/workspace/cover-letters/${projectId}`} onRetry={() => { setError(null); void load().catch(setError); }} /></main>;
  if (!data) return <main id="main" className="resume-shell"><p role="status">Loading private cover letter…</p></main>;
  const pending = data.suggestions.filter((item) => item.decision === 'pending').length; const accepted = data.suggestions.filter((item) => item.decision === 'accepted').length;
  return <main id="main" className="resume-shell"><header className="resume-editor-head"><div><Link href="/workspace/cover-letters">← Cover Letters</Link><h1>{data.project.title}</h1><p>{data.target.roleTitle}{data.target.companyName ? ` at ${data.target.companyName}` : ''} · {data.project.tone} · {data.project.lengthCode}</p></div><span className="resume-save-state" role="status">{state}</span></header>{error && <div className="resume-alert resume-alert-error" role="alert">{error.message}</div>}<div className="resume-editor-grid"><section className="resume-writing"><div className="resume-section-head"><div><h2>Private draft</h2><p>Each paragraph must retain at least one exact confirmed fact. Editing resets paragraph review.</p></div>{sections.length ? <button className="btn btn-secondary" disabled={busy} onClick={save}>Save edits</button> : <button className="btn btn-primary" disabled={busy} onClick={generate}>{busy ? 'Generating…' : 'Generate from confirmed facts'}</button>}</div>{sections.map((section, index) => <article className="resume-fact" key={section.id}><label>Paragraph {index + 1}<textarea rows={5} value={section.sectionText} onChange={(event) => setSections((current) => current.map((item) => item.id === section.id ? { ...item, sectionText: event.target.value } : item))} /></label><div className="provenance"><strong>Fact lineage</strong>{section.evidenceIds.map((id) => <small key={id}>{evidenceById.get(id) || id}</small>)}</div><span className={`status-chip status-${section.decision}`}>{section.decision}</span></article>)}</section><aside className="resume-sidebar"><section><h2>Paragraph review</h2><p>Accept or reject every paragraph before creating an immutable version.</p>{data.suggestions.map((item, index) => <article className="resume-suggestion" key={item.id}><strong>Paragraph {index + 1} · {item.decision}</strong><p>{item.suggestionText}</p><small>Lineage: {item.evidenceIds.map((id) => evidenceById.get(id) || id).join(' · ')}</small>{item.decision === 'pending' && <div><button className="btn btn-primary" disabled={busy} onClick={() => decide(item, 'accepted')}>Accept</button><button className="btn btn-secondary" disabled={busy} onClick={() => decide(item, 'rejected')}>Reject</button></div>}</article>)}</section><section><h2>Version & PDF</h2><p>{pending ? `${pending} paragraph decisions remaining.` : accepted ? 'Fact checks complete. You can freeze a version.' : 'At least one accepted paragraph is required.'}</p><button className="btn btn-primary" disabled={busy || pending > 0 || accepted === 0} onClick={version}>Create version</button><button className="btn btn-secondary" disabled={busy || data.versions.length === 0} onClick={exportPdf}>Download latest PDF</button><small>PDF links expire in 15 minutes; objects are deleted after 7 days.</small></section><section><h2>Safety</h2><p>No external AI. No automatic sending. Deleting revokes active downloads.</p><button className="btn btn-danger" disabled={busy} onClick={remove}>Delete project</button></section></aside></div></main>;
}
