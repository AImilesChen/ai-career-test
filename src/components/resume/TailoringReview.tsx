'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { type TailoringSet, resumeApi } from '@/lib/resume-api';
function requestKey() { return crypto.randomUUID(); }
const confirmedNoUseCodes = new Set(['tailoring_source_missing', 'resume_source_missing', 'resume_ai_provider_unavailable', 'resume_ai_no_safe_suggestions']);

function ReadinessSummary({ tailoring }: { tailoring: TailoringSet }) {
  const used = tailoring.usage?.tailoring;
  const remaining = typeof used === 'number' ? Math.max(0, 3 - used) : null;
  return <section className="resume-v5-tailor-readiness" role="region" aria-label="Tailoring readiness">
    <article className={tailoring.inputs?.resume === 'missing' ? 'is-missing' : 'is-ready'}><span aria-hidden="true">▤</span><div><small>Resume</small><strong>{tailoring.inputs?.resume === 'missing' ? 'Resume unavailable' : 'Resume ready'}</strong><p>{tailoring.context?.fileName || 'Parsed private resume'}</p></div></article>
    <article className={tailoring.inputs?.jobDescription === 'missing' ? 'is-missing' : 'is-ready'}><span aria-hidden="true">◎</span><div><small>Target context</small><strong>{tailoring.inputs?.jobDescription === 'missing' ? 'Job description missing' : 'Job description ready'}</strong><p>{tailoring.inputs?.jobDescription === 'missing' ? 'Required for job-specific tailoring' : 'Requirements available to compare'}</p></div></article>
    <article className="is-ready"><span aria-hidden="true">◇</span><div><small>Entitlement</small><strong>Resume Direction Pack active</strong><p>{remaining === null ? 'Usage verified by the service' : `${remaining} of 3 remaining`}</p></div></article>
  </section>;
}

function TailoringSteps() {
  return <ol className="resume-v5-tailor-steps" aria-label="Tailoring steps">
    <li><span>1</span><div><strong>Confirm inputs</strong><p>Use the parsed resume and a target job description.</p></div></li>
    <li><span>2</span><div><strong>Compare requirements</strong><p>Match job requirements to evidence already in the resume.</p></div></li>
    <li><span>3</span><div><strong>Review suggestions</strong><p>Accept or reject each source-backed change yourself.</p></div></li>
  </ol>;
}

export function TailoringReview({ scanId }: { scanId: string }) {
  const [set, setSet] = useState<TailoringSet | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [editingJobDescription, setEditingJobDescription] = useState(false);
  const [notice, setNotice] = useState('');
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const load = useCallback(async () => { try { setSet(await resumeApi.getTailoring(scanId)); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('Tailoring could not be loaded.', 0, 'network_error')); } }, [scanId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  async function start() {
    setBusy('start');
    setError(null);
    try { setSet(await resumeApi.startTailoring(scanId, requestKey())); setError(null); }
    catch (caught) {
      const next = caught instanceof ApiError ? caught : new ApiError('Tailoring could not start.', 0, 'network_error');
      if (next.code === 'tailoring_source_missing' || !confirmedNoUseCodes.has(next.code)) {
        try {
          const refreshed = await resumeApi.getTailoring(scanId);
          setSet(refreshed);
          if (refreshed.status === 'ready') { setError(null); return; }
          setError(confirmedNoUseCodes.has(next.code) ? next : new ApiError('We could not confirm the final generation status. The latest saved state is shown; retry only if no suggestions appear.', next.status, 'generation_status_unknown'));
          return;
        } catch { /* Keep the original service error when refresh is unavailable. */ }
      }
      setError(next);
    } finally { setBusy(''); }
  }
  async function saveJobDescription() {
    const value = jobDescription.trim();
    if (!value) { setError(new ApiError('Paste the target job description to continue.', 400, 'job_description_required')); return; }
    setBusy('jd');
    try { setSet(await resumeApi.addJobDescription(scanId, value, requestKey())); setJobDescription(''); setEditingJobDescription(false); setError(null); setNotice('Job description saved. Tailoring is ready to generate suggestions.'); }
    catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('The job description could not be saved.', 0, 'network_error')); }
    finally { setBusy(''); }
  }
  async function decide(id: string, decision: 'accept' | 'reject') { setBusy(id); try { const result = await resumeApi.decideSuggestion(id, decision, requestKey()); setSet((current) => current ? { ...current, versionId: result.versionId, suggestions: current.suggestions.map((item) => item.id === id ? { ...item, decision: result.decision } : item) } : current); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('The decision could not be saved.', 0, 'network_error')); } finally { setBusy(''); } }
  const counts = useMemo(() => ({ accepted: set?.suggestions.filter((item) => item.decision === 'accepted').length ?? 0, rejected: set?.suggestions.filter((item) => item.decision === 'rejected').length ?? 0 }), [set]);

  if (error && !set) {
    const denied = error.status === 403 || error.code.includes('revoked'); const conflict = error.status === 409;
    return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-locked"><span className="resume-v5-state-icon">{denied ? '⊘' : '!'}</span><p className="resume-v5-overline">{denied ? '403 · entitlement denied or revoked' : conflict ? '409 · prerequisite conflict' : 'Private service state'}</p><h1>{denied ? 'Tailoring is unavailable' : 'Traceable tailoring could not be loaded'}</h1><p>{error.message}</p><div className="resume-v5-actions">{!denied && <button className="btn btn-primary" onClick={() => void load()}>Try again</button>}<Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Back to evidence</Link><Link className="btn btn-quiet" href="/pricing">Review Pack access</Link></div></section></main>;
  }
  if (!set) return <main id="main" className="resume-v5-page"><section className="resume-v5-state" aria-live="polite"><div className="resume-spinner"/><h1>Verifying tailoring access…</h1><p>Suggestions stay hidden until ownership and Pack access are confirmed.</p></section></main>;

  const resumeMissing = set.inputs?.resume === 'missing';
  const jdMissing = set.inputs?.jobDescription === 'missing';
  const allowanceConfirmedUnused = Boolean(error && confirmedNoUseCodes.has(error.code));
  const noSafeSuggestions = error?.code === 'resume_ai_no_safe_suggestions';
  const showJobDescriptionForm = !resumeMissing && (jdMissing || editingJobDescription);
  if (set.status === 'not_started') return <main id="main" className="resume-v5-page"><div className="shell resume-v5-tailor-setup">
    <header className="resume-v5-work-header"><div><p className="resume-v5-kicker">AI resume tailoring</p><h1>{resumeMissing ? 'Resume evidence is unavailable' : jdMissing ? 'Add a job description to continue' : 'Generate evidence-grounded suggestions'}</h1><p>{resumeMissing ? 'Tailoring requires a successfully parsed resume. Return to the evidence page to confirm the source or start a new scan.' : jdMissing ? 'Your resume is ready. Add the job description you want to target, then we’ll compare its requirements with evidence from your resume.' : 'Compare the target role with your source resume, then review every proposed change before accepting it.'}</p></div><Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Back to evidence</Link></header>
    <ReadinessSummary tailoring={set} />
    {notice && <p className="resume-v5-no-charge" role="status" tabIndex={-1} ref={noticeRef}>{notice}</p>}
    {noSafeSuggestions ? <div className="resume-v5-alert is-info" role="status"><strong>No safe improvements were found</strong><span>Your resume may already be clear, or the target role may not match evidence in the resume closely enough for a safe rewrite.</span><small>Your allowance was not used.</small><div className="resume-v5-actions"><button className="btn btn-secondary" onClick={() => setEditingJobDescription(true)}>Edit job description</button><Link className="btn btn-quiet" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Review resume evidence</Link></div></div> : error ? <div className="resume-v5-alert is-error" role="alert"><strong>{resumeMissing || jdMissing ? 'A required input is missing' : 'Suggestions could not be generated'}</strong><span>{error.message}</span>{allowanceConfirmedUnused && <small>Your tailoring allowance has not been used.</small>}</div> : null}
    {showJobDescriptionForm ? <section className="resume-v5-jd-recovery" aria-labelledby="jd-recovery-title"><div><p className="resume-v5-overline">{jdMissing ? 'Required input' : 'Target context'}</p><h2 id="jd-recovery-title">{jdMissing ? 'Add the target job description' : 'Replace the target job description'}</h2><p>Paste the complete role description here. Your parsed resume stays attached, and saving this JD does not use another ATS scan or tailoring use.</p></div><label htmlFor="tailoring-job-description">Target job description</label><textarea id="tailoring-job-description" value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} maxLength={50000} rows={9} placeholder="Paste the responsibilities, qualifications, and requirements for the role…"/><div className="resume-v5-jd-actions"><small>{jobDescription.length.toLocaleString()} / 50,000 characters</small><div className="resume-v5-actions">{editingJobDescription && <button className="btn btn-quiet" onClick={() => { setEditingJobDescription(false); setJobDescription(''); }}>Cancel</button>}<button className="btn btn-primary" disabled={busy === 'jd' || !jobDescription.trim()} onClick={() => void saveJobDescription()}>{busy === 'jd' ? 'Saving job description…' : 'Save job description'}</button></div></div><p className="resume-v5-no-charge">✓ Your tailoring allowance has not been used.</p></section> : null}
    {!jdMissing && !resumeMissing && !editingJobDescription ? <section className="resume-v5-tailor-launch"><div><p className="resume-v5-overline">Ready to compare</p><h2>Review before anything changes</h2><p>DeepSeek receives only minimized resume passages and extracted requirement terms. Suggestions are checked against the source and are never applied automatically.</p><div className="resume-v5-actions"><button className="btn btn-primary" disabled={busy === 'start'} onClick={() => void start()}>{busy === 'start' ? 'Generating and validating…' : noSafeSuggestions ? 'Try again' : 'Generate AI suggestions'}</button></div><small>A tailoring use is counted only after validated suggestions are successfully saved. Pre-generation validation and provider failures do not use your allowance; after a lost connection, this page rechecks the saved state.</small></div><aside><strong>What you get</strong><p>Side-by-side original and proposed wording, the reason for each change, matched job requirements, and source-span references.</p></aside></section> : null}
    <section className="resume-v5-tailor-how"><div><p className="resume-v5-overline">How it works</p><h2>Three controlled steps</h2></div><TailoringSteps /></section>
  </div></main>;
  if (set.status !== 'ready') { const revoked = set.status === 'entitlement_revoked'; return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-locked"><span className="resume-v5-state-icon">{revoked ? '⊘' : '0'}</span><p className="resume-v5-overline">{revoked ? 'Access revoked' : 'Quota exhausted'}</p><h1>{revoked ? 'Resume Direction Pack access is unavailable' : 'No tailoring uses remain'}</h1><p>{revoked ? 'This entitlement may have been refunded or revoked. No suggestions or versions are available.' : 'The Pack includes 3 finite tailoring uses and usage does not automatically reset.'}</p><div className="resume-v5-actions"><Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Back to evidence</Link><Link className="btn btn-quiet" href="/pricing">Review Pack access</Link></div></section></main>; }

  return <main id="main" className="resume-v5-page"><div className="shell resume-v5-tailor">
    <header className="resume-v5-work-header"><div><p className="resume-v5-kicker">Resume tailoring</p><h1>Review every proposed change</h1><p>Accept only claims supported by your source resume. This tool cannot add facts.</p>{set.generation?.provider === 'DeepSeek' && <p className="resume-v5-ai-badge">Generated by DeepSeek · source-validated</p>}</div>{set.versionId && <Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}/versions/${encodeURIComponent(set.versionId)}`}>Review version</Link>}</header>
    {error && <div className="resume-v5-alert is-error" role="alert"><strong>{error.status === 409 ? 'Decision already recorded' : error.status === 403 ? 'Access revoked' : 'Decision not saved'}</strong><span>{error.message}</span></div>}
    <div className="resume-v5-tailor-grid">
      <aside id="supported-evidence" className="resume-v5-tailor-evidence"><section className="resume-v5-panel"><div className="resume-v5-panel-title"><h2>Supported evidence</h2><span className="resume-v5-green">✓</span></div><p>Every accepted rewrite must retain a source-span reference.</p><ul>{set.suggestions.flatMap((item) => item.resumeSpanIds.map((span) => <li key={`${item.id}-${span}`}><strong>{span}</strong><span>{item.sourceText}</span></li>))}</ul></section><section className="resume-v5-panel is-warning"><div className="resume-v5-panel-title"><h2>Missing evidence</h2><span>!</span></div><p>A suggestion without resume spans cannot be accepted. Add real facts to the source document instead.</p></section></aside>
      <section className="resume-v5-suggestions" aria-label="Proposed resume edits">{set.suggestions.length ? set.suggestions.map((suggestion) => <article className={`resume-v5-suggestion ${suggestion.decision}`} key={suggestion.id}><header><span>Improvement suggestion</span><strong>{suggestion.title}</strong></header><div className="resume-v5-suggestion-body"><div className="resume-v5-copy original"><span>Original</span><p>{suggestion.sourceText}</p></div><span className="resume-v5-diff-arrow" aria-hidden="true">↓</span><div className="resume-v5-copy proposed"><span>Proposed</span><p>{suggestion.proposedText}</p></div><div className="resume-v5-provenance"><strong>Why this matters</strong><p>{suggestion.rationale}</p>{suggestion.resumeSpanIds.length > 0 && <a className="resume-v5-source-reference" href="#supported-evidence">Source Reference</a>}<span>Resume spans: {suggestion.resumeSpanIds.join(', ') || 'missing — cannot accept'}</span><span>Matched requirements: {(suggestion.jdRequirementLabels?.length ? suggestion.jdRequirementLabels : suggestion.jdRequirementIds).join(', ') || 'none'}</span></div></div><footer>{suggestion.decision === 'proposed' ? <><button className="btn btn-secondary" disabled={busy === suggestion.id} onClick={() => void decide(suggestion.id, 'reject')}>Reject</button><button className="btn btn-primary" disabled={busy === suggestion.id || !suggestion.resumeSpanIds.length} onClick={() => void decide(suggestion.id, 'accept')}>{busy === suggestion.id ? 'Saving…' : 'Accept change'}</button></> : <><span className={`resume-v5-decision ${suggestion.decision}`} aria-hidden="true">{suggestion.decision === 'accepted' ? '✓' : '×'}</span><h2>{suggestion.decision}</h2><p>Decision saved by the private service.</p></>}</footer></article>) : <div className="resume-v5-panel"><h2>No traceable suggestions returned</h2><p>The service did not provide any source-backed edits. Nothing has been invented.</p></div>}</section>
      <aside className="resume-v5-tailor-rail"><section className="resume-v5-panel"><h2>Decision history</h2><div className="resume-v5-decision-row"><span>✓ Accepted</span><strong>{counts.accepted}</strong></div><div className="resume-v5-decision-row"><span>× Rejected</span><strong>{counts.rejected}</strong></div></section><section className="resume-v5-panel resume-v5-ledger is-gold"><div className="resume-v5-panel-title"><h2>Usage Ledger</h2><span>◈</span></div><strong className="resume-v5-usage-number">{set.usage?.tailoring ?? '—'} / 3</strong><p>Tailoring uses consumed</p><small>Usage totals do not automatically reset.</small></section><section className="resume-v5-private-note"><strong>Minimized provider request</strong><p>Only selected resume passages and extracted requirement terms are sent to the official DeepSeek API; contact-like lines and account identifiers are excluded.</p></section></aside>
    </div>
  </div></main>;
}
