'use client';

import {ReviewEdits,includedExports} from './ReviewWorkspace';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { type TailoringSet, type TailoringSuggestion, resumeApi } from '@/lib/resume-api';
function requestKey() { return crypto.randomUUID(); }
const confirmedNoUseCodes = new Set(['tailoring_source_missing', 'resume_source_missing', 'resume_ai_provider_unavailable', 'resume_ai_invalid_response', 'resume_ai_no_safe_suggestions', 'scan_state_changed']);
function generationFailureCopy(error: ApiError) {
  if (error.code === 'resume_ai_no_safe_suggestions') return { title: 'We couldn’t generate a validated draft', detail: 'No wording changes passed the evidence checks. Your resume and job description are still ready, and you can try generation again.' };
  if (error.code === 'resume_ai_invalid_response') return { title: 'DeepSeek returned an unusable response', detail: 'The response did not pass the required format and evidence checks.' };
  if (error.code === 'resume_ai_provider_unavailable') return { title: 'DeepSeek is temporarily unavailable', detail: 'The provider could not complete this generation request.' };
  if (error.code === 'network_error') return { title: 'The connection was interrupted', detail: 'The request ended before the server reached a confirmed final state.' };
  if (error.code === 'timeout') return { title: 'The generation request timed out', detail: 'The server may still be processing the request, so a retry is not yet safe.' };
  if (error.code === 'idempotency_in_progress') return { title: 'Generation is still processing', detail: 'The original request has not reached a confirmed saved result yet.' };
  if (error.code === 'invalid_response') return { title: 'The service returned an invalid response', detail: 'The client could not validate the response, so the server result is not yet confirmed.' };
  if (error.code === 'scan_state_changed') return { title: 'The target changed during generation', detail: 'The result was discarded because the resume, job description, or allowance changed.' };
  return { title: 'Generation request failed', detail: error.message };
}
function evidenceAnchor(spanId: string) { return `evidence-${spanId.replace(/[^a-z0-9_-]/gi, '-')}`; }
function SuggestionDetails({ suggestion, onSource }: { suggestion: TailoringSuggestion; onSource: (spanId: string) => void }) {
  return <div className="resume-v5-suggestion-body"><div className="resume-v5-copy original"><span>Original</span><p>{suggestion.sourceText}</p></div><span className="resume-v5-diff-arrow" aria-hidden="true">↓</span><div className="resume-v5-copy proposed"><span>Proposed</span><p>{suggestion.proposedText}</p></div><div className="resume-v5-provenance"><strong>Why this matters</strong><p>{suggestion.rationale}</p>{suggestion.resumeSpanIds.length > 0 && <a className="resume-v5-source-reference" href={`#${evidenceAnchor(suggestion.resumeSpanIds[0])}`} onClick={() => onSource(suggestion.resumeSpanIds[0])}>Source Reference</a>}<span>Resume spans: {suggestion.resumeSpanIds.join(', ') || 'missing — cannot accept'}</span><span>Matched requirements: {(suggestion.jdRequirementLabels?.length ? suggestion.jdRequirementLabels : suggestion.jdRequirementIds).join(', ') || 'none'}</span></div></div>;
}

function ReadinessSummary({ tailoring }: { tailoring: TailoringSet }) {
  const used = tailoring.usage?.tailoring;
  const remaining = typeof used === 'number' ? Math.max(0, (tailoring.usage?.tailoringLimit ?? 3) - used) : null;
  return <section className="resume-v5-tailor-readiness" role="region" aria-label="Tailoring readiness">
    <article className={tailoring.inputs?.resume === 'missing' ? 'is-missing' : 'is-ready'}><span aria-hidden="true">▤</span><div><small>Resume</small><strong>{tailoring.inputs?.resume === 'missing' ? 'Resume unavailable' : 'Resume ready'}</strong><p>{tailoring.context?.fileName || 'Parsed private resume'}</p></div></article>
    <article className={tailoring.inputs?.jobDescription === 'missing' ? 'is-missing' : 'is-ready'}><span aria-hidden="true">◎</span><div><small>Target context</small><strong>{tailoring.inputs?.jobDescription === 'missing' ? 'Job description missing' : 'Job description ready'}</strong><p>{tailoring.inputs?.jobDescription === 'missing' ? 'Required for job-specific tailoring' : 'Requirements available to compare'}</p></div></article>
    <article className="is-ready"><span aria-hidden="true">◇</span><div><small>Entitlement</small><strong>Resume Direction Pack active</strong><p>{remaining === null ? 'Usage verified by the service' : `${remaining} of ${tailoring.usage?.tailoringLimit ?? 3} remaining`}</p></div></article>
  </section>;
}

function TailoringSteps() {
  return <ol className="resume-v5-tailor-steps" aria-label="Tailoring steps">
    <li><span>1</span><div><strong>Confirm inputs</strong><p>Use the parsed resume and a target job description.</p></div></li>
    <li><span>2</span><div><strong>Compare requirements</strong><p>Match job requirements to evidence already in the resume.</p></div></li>
    <li><span>3</span><div><strong>Review suggestions</strong><p>Accept or reject each source-backed change yourself.</p></div></li>
  </ol>;
}

function ReviewEvidenceGaps({ tailoring }: { tailoring: TailoringSet }) {
  if (!tailoring.evidenceGaps?.length) return null;
  return <section className="resume-v5-panel" role="region" aria-label="Requirements not added"><h2>Not added</h2><p>These requirements were not added because the source resume does not contain supporting evidence.</p><ul>{tailoring.evidenceGaps.map((gap) => <li key={gap.id}><strong>{gap.label}</strong><span>{gap.rationale}</span></li>)}</ul></section>;
}

export function TailoringReview({ scanId }: { scanId: string }) {
  const [set, setSet] = useState<TailoringSet | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [editingJobDescription, setEditingJobDescription] = useState(false);
  const [activeSpanId, setActiveSpanId] = useState('');
  const load = useCallback(async () => { try { setSet(await resumeApi.getTailoring(scanId)); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('Tailoring could not be loaded.', 0, 'network_error')); } }, [scanId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const firstSpan = set?.status === 'ready' ? set.suggestions.find((item) => item.decision === 'proposed')?.resumeSpanIds[0] || set.suggestions[0]?.resumeSpanIds[0] : '';
    if (!activeSpanId && firstSpan) setActiveSpanId(firstSpan);
  }, [activeSpanId, set]);
  async function start() {
    setBusy('start');
    setError(null);
    try { setSet(await resumeApi.startTailoring(scanId, requestKey())); setError(null); }
    catch (caught) {
      const next = caught instanceof ApiError ? caught : new ApiError('Tailoring could not start.', 0, 'network_error');
      try {
        const refreshed = await resumeApi.getTailoring(scanId);
        setSet(refreshed);
        if (refreshed.status === 'ready' || refreshed.outcome) { setError(null); return; }
        setError(next);
        return;
      } catch { /* Keep the original service error when refresh is unavailable. */ }
      setError(next);
    } finally { setBusy(''); }
  }
  async function checkLatestStatus() {
    const unresolved = error;
    if (!unresolved) return;
    setBusy('status');
    try {
      const refreshed = await resumeApi.getTailoring(scanId);
      setSet(refreshed);
      if (refreshed.status === 'ready' || refreshed.outcome) setError(null);
      else setError(unresolved);
    } catch { setError(unresolved); }
    finally { setBusy(''); }
  }
  async function saveJobDescription() {
    const value = jobDescription.trim();
    if (!value) { setError(new ApiError('Paste the target job description to continue.', 400, 'job_description_required')); return; }
    setBusy('jd');
    try {
      const updated = await resumeApi.addJobDescription(scanId, value, requestKey());
      setSet(updated);
      setJobDescription('');
      setEditingJobDescription(false);
      if (!error || updated.targetChanged === true) setError(null);
    }
    catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('The job description could not be saved.', 0, 'network_error')); }
    finally { setBusy(''); }
  }
  async function decide(id: string, decision: 'accept' | 'reject') { setBusy(id); try { const result = await resumeApi.decideSuggestion(id, decision, requestKey()); setSet((current) => current ? { ...current, versionId: result.versionId, suggestions: current.suggestions.map((item) => item.id === id ? { ...item, decision: result.decision } : item) } : current); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('The decision could not be saved.', 0, 'network_error')); } finally { setBusy(''); } }
  const counts = useMemo(() => {
    const accepted = set?.suggestions.filter((item) => item.decision === 'accepted').length ?? 0;
    const rejected = set?.suggestions.filter((item) => item.decision === 'rejected').length ?? 0;
    const total = set?.suggestions.length ?? 0;
    return { accepted, rejected, pending: Math.max(0, total - accepted - rejected), reviewed: accepted + rejected, total };
  }, [set]);
  const evidence = useMemo(() => {
    const unique = new Map<string, string>();
    for (const item of set?.suggestions ?? []) for (const span of item.resumeSpanIds) if (!unique.has(span)) unique.set(span, item.sourceText);
    return [...unique.entries()].map(([spanId, sourceText]) => ({ spanId, sourceText }));
  }, [set]);
  const matchedRequirements = useMemo(() => [...new Set([...(set?.matchedRequirements ?? []).map((item) => item.label), ...(set?.suggestions ?? []).flatMap((item) => item.jdRequirementLabels?.length ? item.jdRequirementLabels : item.jdRequirementIds)])], [set]);

  if (error && !set) {
    const denied = error.status === 403 || error.code.includes('revoked'); const conflict = error.status === 409;
    return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-locked"><span className="resume-v5-state-icon">{denied ? '⊘' : '!'}</span><p className="resume-v5-overline">{denied ? '403 · entitlement denied or revoked' : conflict ? '409 · prerequisite conflict' : 'Private service state'}</p><h1>{denied ? 'Tailoring is unavailable' : 'Traceable tailoring could not be loaded'}</h1><p>{error.message}</p><div className="resume-v5-actions">{!denied && <button className="btn btn-primary" onClick={() => void load()}>Try again</button>}<Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Back to evidence</Link><Link className="btn btn-quiet" href="/pricing">Review Pack access</Link></div></section></main>;
  }
  if (!set) return <main id="main" className="resume-v5-page"><section className="resume-v5-state" aria-live="polite"><div className="resume-spinner"/><h1>Verifying tailoring access…</h1><p>Suggestions stay hidden until ownership and Pack access are confirmed.</p></section></main>;

  const resumeMissing = set.inputs?.resume === 'missing';
  const jdMissing = set.inputs?.jobDescription === 'missing';
  const allowanceConfirmedUnused = Boolean(error && confirmedNoUseCodes.has(error.code));
  const noSafeSuggestions = set.outcome === 'needs_more_detail' || error?.code === 'resume_ai_no_safe_suggestions';
  const alreadyMatched = set.outcome === 'already_matched';
  const completedWithoutRewrite = noSafeSuggestions || alreadyMatched;
  const operationalError = Boolean(error && !completedWithoutRewrite && !resumeMissing && !jdMissing);
  const failureCopy = error ? generationFailureCopy(error) : null;
  const showJobDescriptionForm = !resumeMissing && (jdMissing || editingJobDescription);
  const remainingTailoring = typeof set.usage?.tailoring === 'number' ? Math.max(0, (set.usage.tailoringLimit ?? 3) - set.usage.tailoring) : null;
  if (set.status === 'not_started') return <main id="main" className="resume-v5-page"><div className="shell resume-v5-tailor-setup">
    <header className="resume-v5-work-header"><div><p className="resume-v5-kicker">AI resume tailoring</p><h1>{noSafeSuggestions ? 'We need a little more detail to tailor your resume' : alreadyMatched ? 'Your resume already matches this role well' : operationalError ? 'Suggestions were not generated' : resumeMissing ? 'Resume evidence is unavailable' : jdMissing ? 'Add a job description to continue' : 'Generate evidence-grounded suggestions'}</h1><p>{noSafeSuggestions ? 'We compared your resume with the target role, but there is not enough verified detail to create a useful rewrite without making assumptions.' : alreadyMatched ? 'We found no useful source-backed rewrite to add because the target requirements are already supported clearly by your resume.' : operationalError ? 'Your resume and target job description are still ready. Review the exact failure below before choosing the next step.' : resumeMissing ? 'Tailoring requires a successfully parsed resume. Return to the evidence page to confirm the source or start a new scan.' : jdMissing ? 'Your resume is ready. Add the job description you want to target, then we’ll compare its requirements with evidence from your resume.' : 'Compare the target role with your source resume, then review every proposed change before accepting it.'}</p></div>{!completedWithoutRewrite && !operationalError && <Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Back to evidence</Link>}</header>
    {completedWithoutRewrite ? <section className="resume-v5-result-summary" role="region" aria-label="Compared inputs"><div><small>Resume</small><strong>{set.context?.fileName || 'Parsed private resume'}</strong></div><div><small>Target</small><strong>Job description compared</strong></div></section> : <ReadinessSummary tailoring={set} />}
    {noSafeSuggestions ? <div className="resume-v5-alert is-info resume-v5-guided-empty" role="status"><strong>Comparison complete</strong><span>No source-backed rewrites were generated. The ATS scan result remains available, and no rewrite was saved.</span><small>No credit used · {remainingTailoring === null ? 'Allowance unchanged' : `${remainingTailoring} credits remaining`}</small><div className="resume-v5-actions"><Link className="btn btn-primary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Review scan results</Link><button className="btn btn-secondary" onClick={() => setEditingJobDescription(true)}>Edit target job description</button></div></div> : alreadyMatched ? <div className="resume-v5-alert is-info resume-v5-guided-empty" role="status"><strong>Comparison complete</strong><span>Your resume already provides clear support for the target requirements, so no rewrite was saved.</span><small>No credit used · {remainingTailoring === null ? 'Allowance unchanged' : `${remainingTailoring} credits remaining`}</small><div className="resume-v5-actions"><Link className="btn btn-primary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Review resume evidence</Link><button className="btn btn-secondary" onClick={() => setEditingJobDescription(true)}>Edit target job description</button></div></div> : error ? <div className="resume-v5-alert is-error resume-v5-generation-error" role="alert"><strong>{resumeMissing || jdMissing ? 'A required input is missing' : failureCopy?.title}</strong><span>{resumeMissing || jdMissing ? error.message : failureCopy?.detail}</span>{operationalError && <span>Error type: {error.code}</span>}{operationalError && <span>{allowanceConfirmedUnused ? 'No suggestions were saved.' : 'Suggestion result is not confirmed; no saved suggestions are visible yet.'}</span>}<small>{allowanceConfirmedUnused ? `No use deducted · ${remainingTailoring === null ? 'allowance unchanged' : `${remainingTailoring} of ${set.usage?.tailoringLimit ?? 3} remaining`}` : 'Usage could not be confirmed. Check the latest status before retrying.'}</small>{operationalError && <span>{allowanceConfirmedUnused ? 'It is safe to try generation again.' : 'Do not retry until the latest status is confirmed.'}</span>}{operationalError && <div className="resume-v5-actions">{allowanceConfirmedUnused ? <button className="btn btn-primary" disabled={busy === 'start'} onClick={() => void start()}>{busy === 'start' ? 'Generating and validating…' : 'Try generation again'}</button> : <button className="btn btn-primary" disabled={busy === 'status'} onClick={() => void checkLatestStatus()}>{busy === 'status' ? 'Checking latest status…' : 'Check latest status'}</button>}<button className="btn btn-secondary" onClick={() => setEditingJobDescription(true)}>Edit target job description</button></div>}</div> : null}
    {showJobDescriptionForm ? <section className="resume-v5-jd-recovery" aria-labelledby="jd-recovery-title"><div><p className="resume-v5-overline">{jdMissing ? 'Required input' : 'Target context'}</p><h2 id="jd-recovery-title">{jdMissing ? 'Add the target job description' : 'Replace the target job description'}</h2><p>Paste the complete role description here. Your parsed resume stays attached, and saving this JD does not use another ATS scan or tailoring use.</p></div><label htmlFor="tailoring-job-description">Target job description</label><textarea id="tailoring-job-description" value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} maxLength={50000} rows={9} placeholder="Paste the responsibilities, qualifications, and requirements for the role…"/><div className="resume-v5-jd-actions"><small>{jobDescription.length.toLocaleString()} / 50,000 characters</small><div className="resume-v5-actions">{editingJobDescription && <button className="btn btn-quiet" onClick={() => { setEditingJobDescription(false); setJobDescription(''); }}>Cancel</button>}<button className="btn btn-primary" disabled={busy === 'jd' || !jobDescription.trim()} onClick={() => void saveJobDescription()}>{busy === 'jd' ? 'Saving job description…' : 'Save job description'}</button></div></div><p className="resume-v5-no-charge">✓ Your tailoring allowance has not been used.</p></section> : null}
    {!jdMissing && !resumeMissing && !editingJobDescription && !completedWithoutRewrite && !operationalError ? <section className="resume-v5-tailor-launch"><div><p className="resume-v5-overline">Ready to compare</p><h2>Review before anything changes</h2><p>DeepSeek receives only minimized resume passages and extracted requirement terms. Suggestions are checked against the source and are never applied automatically.</p><div className="resume-v5-actions"><button className="btn btn-primary" disabled={busy === 'start'} onClick={() => void start()}>{busy === 'start' ? 'Generating and validating…' : 'Generate AI suggestions'}</button></div><small>A tailoring use is counted only after validated suggestions are successfully saved. Pre-generation validation and provider failures do not use your allowance; after a lost connection, this page rechecks the saved state.</small></div><aside><strong>What you get</strong><p>Side-by-side original and proposed wording, the reason for each change, matched job requirements, and source-span references.</p></aside></section> : null}
    {!completedWithoutRewrite && !operationalError && <section className="resume-v5-tailor-how"><div><p className="resume-v5-overline">How it works</p><h2>Three controlled steps</h2></div><TailoringSteps /></section>}
  </div></main>;
  if (set.status !== 'ready') { const revoked = set.status === 'entitlement_revoked'; return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-locked"><span className="resume-v5-state-icon">{revoked ? '⊘' : '0'}</span><p className="resume-v5-overline">{revoked ? 'Access revoked' : 'Quota exhausted'}</p><h1>{revoked ? 'Resume Direction Pack access is unavailable' : 'No tailoring uses remain'}</h1><p>{revoked ? 'This entitlement may have been refunded or revoked. No suggestions or versions are available.' : 'The Pack includes 3 finite tailoring uses and usage does not automatically reset.'}</p><div className="resume-v5-actions"><Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Back to evidence</Link><Link className="btn btn-quiet" href="/pricing">Review Pack access</Link></div></section></main>; }

  if(set.usage?.exportLimit===includedExports && set.suggestions.length && set.scanId===scanId)
    return <ReviewEdits key={set.id} data={set} busy={busy} decide={decide} feedback={error&&<p role="alert">{error.message}</p>}/>;
  return <main id="main" className="resume-v5-page"><div className="shell resume-v5-tailor">
    <header className="resume-v5-work-header"><div><p className="resume-v5-kicker">Resume tailoring</p><h1>Recommended rewrites</h1><p>Accept only claims supported by your source resume. This tool cannot add facts.</p>{set.generation?.provider === 'DeepSeek' && <p className="resume-v5-ai-badge">AI-generated · verified against your resume</p>}<p className="resume-v5-review-progress" role="status">{counts.reviewed} of {counts.total} reviewed · {counts.pending} pending</p></div>{set.versionId && <div className="resume-v5-version-action">{counts.pending === 0 ? <Link className="btn btn-primary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}/versions/${encodeURIComponent(set.versionId)}`}>Create tailored resume</Link> : <small>Review {counts.pending} pending {counts.pending === 1 ? 'suggestion' : 'suggestions'} to create your tailored resume.</small>}</div>}</header>
    {error && <div className="resume-v5-alert is-error" role="alert"><strong>{error.status === 409 ? 'Decision already recorded' : error.status === 403 ? 'Access revoked' : 'Decision not saved'}</strong><span>{error.message}</span></div>}
    <div className="resume-v5-tailor-grid">
      <aside id="supported-evidence" className="resume-v5-tailor-evidence" aria-label="Supported evidence"><section className="resume-v5-panel"><div className="resume-v5-panel-title"><h2>Supported evidence</h2><span className="resume-v5-green">✓</span></div><p>Select a source reference to verify the exact resume evidence.</p><ul>{evidence.map(({ spanId, sourceText }) => <li id={evidenceAnchor(spanId)} className={activeSpanId === spanId ? 'is-active' : ''} key={spanId}><strong>{spanId}</strong><span>{sourceText}</span></li>)}</ul></section><details className="resume-v5-panel is-warning resume-v5-evidence-help"><summary>When evidence is missing</summary><p>A suggestion without resume spans cannot be accepted. Add real facts to the source document instead.</p></details></aside>
      <section className="resume-v5-suggestions" aria-label="Proposed resume edits">{set.suggestions.length ? set.suggestions.map((suggestion, index) => <article className={`resume-v5-suggestion ${suggestion.decision}`} key={suggestion.id} onMouseEnter={() => setActiveSpanId(suggestion.resumeSpanIds[0] || '')} onFocusCapture={() => setActiveSpanId(suggestion.resumeSpanIds[0] || '')}><header><span>Suggestion {index + 1} of {counts.total}</span><small>Improvement suggestion</small><strong>{suggestion.title}</strong></header>{suggestion.decision === 'proposed' ? <SuggestionDetails suggestion={suggestion} onSource={setActiveSpanId} /> : <details className="resume-v5-reviewed-details"><summary>{suggestion.decision === 'accepted' ? 'Accepted change · View details' : 'Rejected change · View details'}</summary><SuggestionDetails suggestion={suggestion} onSource={setActiveSpanId} /></details>}<footer>{suggestion.decision === 'proposed' ? <><button className="btn btn-secondary" disabled={busy === suggestion.id} onClick={() => void decide(suggestion.id, 'reject')}>Reject</button><button className="btn btn-primary" disabled={busy === suggestion.id || !suggestion.resumeSpanIds.length} onClick={() => void decide(suggestion.id, 'accept')}>{busy === suggestion.id ? 'Saving…' : 'Accept change'}</button></> : <><span className={`resume-v5-decision ${suggestion.decision}`} aria-hidden="true">{suggestion.decision === 'accepted' ? '✓' : '×'}</span><h2>{suggestion.decision}</h2><p>Decision saved. No additional tailoring allowance was used.</p></>}</footer></article>) : <div className="resume-v5-panel"><h2>No traceable suggestions returned</h2><p>The service did not provide any source-backed edits. Nothing has been invented.</p></div>}</section>
      <aside className="resume-v5-tailor-rail">{matchedRequirements.length > 0 && <section className="resume-v5-panel" role="region" aria-label="Matched job requirements"><h2>Matched job requirements</h2><p>These target requirements are supported by evidence already in your resume.</p><ul>{matchedRequirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul></section>}<ReviewEvidenceGaps tailoring={set} /><section className="resume-v5-panel" role="region" aria-label="Decision history"><h2>Decision history</h2><div className="resume-v5-decision-row"><span>✓ Accepted</span><strong>{counts.accepted}</strong></div><div className="resume-v5-decision-row"><span>× Rejected</span><strong>{counts.rejected}</strong></div><div className="resume-v5-decision-row"><span>○ Pending</span><strong>{counts.pending}</strong></div></section><section className="resume-v5-panel resume-v5-ledger is-gold"><div className="resume-v5-panel-title"><h2>Usage Ledger</h2><span>◈</span></div><strong className="resume-v5-usage-number">{set.usage?.tailoring ?? '—'} / {set.usage?.tailoringLimit ?? 3}</strong><p>{set.usage?.tailoring ?? '—'} of {set.usage?.tailoringLimit ?? 3} tailoring runs used</p><small>Accepting or rejecting suggestions uses no additional allowance. Usage totals do not automatically reset.</small></section><details className="resume-v5-private-note"><summary>Privacy details</summary><strong>Minimized provider request</strong><p>Sent: selected resume passages and extracted requirement terms.</p><p>Excluded: contact-like lines and account identifiers.</p></details></aside>
    </div>
  </div></main>;
}
