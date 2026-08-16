'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { type EvidenceState, type ResumeDeletion, type ResumeHealth, type ResumeScan, type TailoringSet, resumeApi } from '@/lib/resume-api';

const evidenceMeta: Record<EvidenceState, { label: string; icon: string }> = {
  supported: { label: 'Supported', icon: '✓' }, missing_wording: { label: 'Missing wording', icon: '↔' },
  missing_evidence: { label: 'Missing evidence', icon: '×' }, ambiguous: { label: 'Ambiguous', icon: '?' },
};
const evidenceOrder: EvidenceState[] = ['supported', 'missing_wording', 'missing_evidence', 'ambiguous'];
const processing = new Set(['uploading', 'quarantined', 'parsing']);
const confirmedNoUseCodes = new Set(['tailoring_source_missing', 'resume_source_missing', 'resume_ai_provider_unavailable', 'resume_ai_invalid_response', 'resume_ai_no_safe_suggestions', 'resume_ai_outcome_recorded', 'scan_state_changed']);
function requestKey() { return crypto.randomUUID(); }
function tailoringFailureCopy(error: ApiError) {
  if (error.code === 'resume_ai_no_safe_suggestions') return { title: 'We couldn’t generate a validated draft', detail: 'No wording changes passed the evidence checks. Your resume and job description are still ready, and you can try generation again.' };
  if (error.code === 'resume_ai_invalid_response') return { title: 'DeepSeek returned an unusable response', detail: 'No suggestions were saved because the response did not pass the required format and evidence checks.' };
  if (error.code === 'resume_ai_provider_unavailable') return { title: 'DeepSeek is temporarily unavailable', detail: 'The provider could not complete this generation request.' };
  if (error.code === 'network_error') return { title: 'The connection was interrupted', detail: 'The request ended before the server reached a confirmed final state.' };
  if (error.code === 'timeout') return { title: 'The generation request timed out', detail: 'The server may still be processing the request.' };
  if (error.code === 'idempotency_in_progress') return { title: 'Generation is still processing', detail: 'The original request has not reached a confirmed saved result yet.' };
  if (error.code === 'invalid_response') return { title: 'The service returned an invalid response', detail: 'The client could not validate the response.' };
  if (error.code === 'scan_state_changed') return { title: 'The target changed during generation', detail: 'The result was discarded because the resume, job description, or allowance changed.' };
  if (error.code === 'resume_ai_outcome_recorded') return { title: 'Comparison completed', detail: 'No rewrite was saved. Check the latest result before choosing another action.' };
  return { title: 'Suggestions were not generated', detail: error.message };
}
function ErrorState({ error, scanId, retry }: { error: ApiError; scanId: string; retry: () => void }) {
  const deleted = error.status === 410 || error.code === 'deleted';
  const denied = error.status === 403 || error.code.includes('revoked');
  const conflict = error.status === 409;
  return <main id="main" className="resume-v5-page"><section className={`resume-v5-state ${denied || deleted ? 'is-locked' : ''}`}><span className="resume-v5-state-icon" aria-hidden="true">{deleted ? '×' : denied ? '⊘' : conflict ? '!' : '↻'}</span><p className="resume-v5-overline">{deleted ? '410 · deleted' : denied ? '403 · access denied' : conflict ? '409 · conflict' : 'Private service state'}</p><h1>{deleted ? 'This scan has been deleted' : denied ? 'This scan is not available to this account' : conflict ? 'This scan is temporarily unavailable' : 'We could not load this private scan'}</h1><p>{error.message}</p><div className="resume-v5-actions">{!deleted && !denied && <button className="btn btn-primary" onClick={retry}>Try again</button>}<Link className="btn btn-secondary" href="/ats-resume-checker">Start a new scan</Link><a className="btn btn-quiet" href="mailto:support@aicareertest.work">Contact support</a></div><small>Resource: {scanId}</small></section></main>;
}

export function ResumeScanView({ scanId }: { scanId: string }) {
  const router = useRouter();
  const [scan, setScan] = useState<ResumeScan | null>(null);
  const [health, setHealth] = useState<ResumeHealth | null>(null);
  const [healthError, setHealthError] = useState<ApiError | null>(null);
  const [healthAiRunning, setHealthAiRunning] = useState(false);
  const healthRequestActiveRef = useRef(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [tailoringError, setTailoringError] = useState<ApiError | null>(null);
  const [tailoringOutcome, setTailoringOutcome] = useState<TailoringSet['outcome']>();
  const [tailoringReady, setTailoringReady] = useState(false);
  const [tailoringQuotaExhausted, setTailoringQuotaExhausted] = useState(false);
  const [tailoringUsage, setTailoringUsage] = useState<number>();
  const [tailoringBusy, setTailoringBusy] = useState('');
  const [tailoringRetrying, setTailoringRetrying] = useState(false);
  const [showJobDescription, setShowJobDescription] = useState(false);
  const [jobDescription, setJobDescription] = useState('');
  const [showAllSupported, setShowAllSupported] = useState(false);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<EvidenceState, boolean>>({ supported: true, missing_wording: false, missing_evidence: true, ambiguous: false });
  const [showCompactAction, setShowCompactAction] = useState(false);
  const jobDescriptionRef = useRef<HTMLTextAreaElement>(null);
  const tailoringFeedbackRef = useRef<HTMLDivElement>(null);
  const tailoringActionRef = useRef<HTMLDivElement>(null);
  const tailoringRequestActiveRef = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletion, setDeletion] = useState<ResumeDeletion | null>(null);
  const load = useCallback(async () => { try { setScan(await resumeApi.getScan(scanId)); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('The scan could not be loaded.', 0, 'network_error')); } }, [scanId]);
  const loadHealth = useCallback(async () => {
    if (healthRequestActiveRef.current) return;
    healthRequestActiveRef.current = true;
    try {
      let result: ResumeHealth;
      try { result = await resumeApi.getResumeHealth(scanId); }
      catch (caught) {
        if (!(caught instanceof ApiError) || !['resume_health_not_ready', 'resume_health_stale'].includes(caught.code)) throw caught;
        result = await resumeApi.createResumeHealth(scanId);
      }
      setHealth(result);
      setHealthError(null);
    } catch (caught) {
      setHealthError(caught instanceof ApiError ? caught : new ApiError('Resume Health is temporarily unavailable.', 0, 'network_error'));
    } finally { healthRequestActiveRef.current = false; }
  }, [scanId]);
  const runHealthAi = useCallback(async () => {
    if (healthAiRunning) return;
    setHealthAiRunning(true);
    setHealthError(null);
    try { setHealth(await resumeApi.enhanceResumeHealth(scanId)); }
    catch (caught) { setHealthError(caught instanceof ApiError ? caught : new ApiError('AI semantic review is temporarily unavailable.', 0, 'network_error')); }
    finally { setHealthAiRunning(false); }
  }, [healthAiRunning, scanId]);
  const applyTailoringResult = useCallback((result: TailoringSet, navigate = true) => {
    if (typeof result.usage?.tailoring === 'number') setTailoringUsage(result.usage.tailoring);
    if (result.status === 'ready' && result.suggestions.length > 0) {
      setTailoringReady(true); setTailoringQuotaExhausted(false); setTailoringOutcome(undefined); setTailoringError(null);
      if (navigate) router.push(`/ats-resume-checker/scan/${encodeURIComponent(scanId)}/tailor`);
      return true;
    }
    if (result.outcome) {
      setTailoringReady(false); setTailoringQuotaExhausted(false); setTailoringOutcome(result.outcome); setTailoringError(null); setShowJobDescription(false);
      return true;
    }
    if (result.status === 'quota_exhausted') {
      setTailoringReady(false); setTailoringQuotaExhausted(true); setTailoringOutcome(undefined); setTailoringError(null);
      return true;
    }
    if (result.status === 'entitlement_revoked') {
      setTailoringError(new ApiError('Resume Direction Pack access is unavailable.', 403, 'entitlement_revoked'));
      return true;
    }
    return false;
  }, [router, scanId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!scan || !['scan_ready', 'no_jd_result', 'jd_mapped_result'].includes(scan.status) || health || healthError) return;
    void loadHealth();
  }, [scan, health, healthError, loadHealth]);
  useEffect(() => {
    if (health?.status !== 'analyzing') return;
    const timer = window.setTimeout(() => { setHealth(null); void loadHealth(); }, 1200);
    return () => window.clearTimeout(timer);
  }, [health, loadHealth]);
  useEffect(() => { if (!scan || !processing.has(scan.status)) return; const timer = window.setTimeout(() => void load(), 2200); return () => window.clearTimeout(timer); }, [scan, load]);
  useEffect(() => {
    if (!scan || !['scan_ready', 'no_jd_result', 'jd_mapped_result'].includes(scan.status)) return;
    let active = true;
    void resumeApi.getTailoring(scanId).then((result) => { if (active) applyTailoringResult(result, false); }).catch(() => { /* The ATS result remains usable when tailoring status cannot be refreshed. */ });
    return () => { active = false; };
  }, [applyTailoringResult, scan, scanId]);
  useEffect(() => { if (showJobDescription) jobDescriptionRef.current?.focus(); }, [showJobDescription]);
  useEffect(() => {
    if (!tailoringError && !tailoringOutcome && !tailoringRetrying) return;
    const feedback = tailoringFeedbackRef.current;
    if (!feedback) return;
    feedback.focus({ preventScroll: true });
    feedback.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [tailoringError, tailoringOutcome, tailoringRetrying]);
  useEffect(() => {
    const action = tailoringActionRef.current;
    if (!action) { setShowCompactAction(false); return; }
    const sync = () => { const rect = action.getBoundingClientRect(); setShowCompactAction(rect.height > 0 && rect.bottom <= 88); };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [scan, showJobDescription, tailoringError, tailoringOutcome, tailoringQuotaExhausted, tailoringReady, tailoringRetrying]);
  const grouped = useMemo(() => Object.fromEntries(evidenceOrder.map((state) => [state, scan?.evidence?.filter((item) => item.state === state) ?? []])) as Record<EvidenceState, NonNullable<ResumeScan['evidence']>>, [scan]);
  async function deleteScan() { setDeleting(true); try { setDeletion(await resumeApi.deleteScan(scanId, requestKey())); setConfirmDelete(false); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('Deletion could not be queued.', 0, 'network_error')); } finally { setDeleting(false); } }

  async function recoverTailoring(original: ApiError) {
    try {
      const latest = await resumeApi.getTailoring(scanId);
      if (applyTailoringResult(latest)) return;
    } catch { /* Preserve the original operation error. */ }
    setTailoringError(original);
  }
  async function startTailoring(withJobDescription = false) {
    if (tailoringRequestActiveRef.current) return;
    const nextJobDescription = jobDescription.trim();
    if (withJobDescription && !nextJobDescription) {
      setTailoringError(new ApiError('Paste the target job description to continue.', 400, 'job_description_required'));
      return;
    }
    tailoringRequestActiveRef.current = true;
    const previousTailoringError = tailoringError;
    setTailoringRetrying(Boolean(previousTailoringError) && !withJobDescription);
    setTailoringBusy(withJobDescription ? 'jd' : 'start');
    setTailoringError(null);
    setTailoringOutcome(undefined);
    try {
      if (withJobDescription) {
        try {
          const updated = await resumeApi.addJobDescription(scanId, nextJobDescription, requestKey());
          if (updated.targetChanged === false && previousTailoringError && !confirmedNoUseCodes.has(previousTailoringError.code)) throw previousTailoringError;
        } catch (saveFailure) {
          if (scan?.jobDescriptionStatus === 'AVAILABLE') throw saveFailure;
          const canonical = await resumeApi.getTailoring(scanId);
          if (canonical.inputs?.jobDescription !== 'ready') throw saveFailure;
          if (typeof canonical.usage?.tailoring === 'number') setTailoringUsage(canonical.usage.tailoring);
        }
        setScan(await resumeApi.getScan(scanId));
      }
      const result = await resumeApi.startTailoring(scanId, requestKey());
      applyTailoringResult(result);
    } catch (caught) {
      await recoverTailoring(caught instanceof ApiError ? caught : new ApiError('Tailoring could not start.', 0, 'network_error'));
    } finally {
      tailoringRequestActiveRef.current = false;
      setTailoringRetrying(false);
      setTailoringBusy('');
    }
  }
  async function checkLatestStatus() {
    if (!tailoringError) return;
    setTailoringBusy('status');
    const unresolved = tailoringError;
    try {
      const latest = await resumeApi.getTailoring(scanId);
      if (!applyTailoringResult(latest)) setTailoringError(unresolved);
    } catch { setTailoringError(unresolved); }
    finally { setTailoringBusy(''); }
  }

  if (deletion) return <main id="main" className="resume-v5-page"><section className="resume-v5-state"><span className="resume-v5-state-icon success">✓</span><p className="resume-v5-overline">{deletion.status === 'completed' ? 'Deleted' : 'Deletion queued'}</p><h1>This scan has been deleted</h1><p>{deletion.status === 'completed' ? 'Private scan data has been removed from active access.' : 'Deletion is queued. This scan is no longer available while private objects are removed.'}</p><Link className="btn btn-primary" href="/ats-resume-checker">Start a new scan</Link></section></main>;
  if (error && !scan) return <ErrorState error={error} scanId={scanId} retry={() => void load()} />;
  if (!scan) return <main id="main" className="resume-v5-page"><section className="resume-v5-state" aria-live="polite"><div className="resume-spinner"/><h1>Verifying private scan access…</h1><p>Ownership and access are checked before any resume content appears.</p></section></main>;
  if (scan.status === 'entitlement_revoked') return <ErrorState error={new ApiError(scan.message || 'Access to this scan was revoked.', 403, 'entitlement_revoked')} scanId={scanId} retry={() => void load()} />;
  if (processing.has(scan.status)) return <main id="main" className="resume-v5-page"><section className="resume-v5-state" aria-live="polite"><div className="resume-spinner"/><p className="resume-v5-overline">{scan.status.replace('_', ' ')}</p><h1>Secure reading in progress</h1><p>The server is validating and parsing your private document. You can safely leave and return to this URL.</p></section></main>;
  if (scan.status === 'parse_failed') return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-error"><span className="resume-v5-state-icon">!</span><p className="resume-v5-overline">Analysis failed</p><h1>We could not safely read this document</h1><p>{scan.message || 'The file may be damaged, encrypted, image-only, or outside the supported limits.'}</p><div className="resume-v5-actions"><Link className="btn btn-primary" href="/ats-resume-checker">Retry with another file</Link><a className="btn btn-secondary" href="mailto:support@aicareertest.work">Contact support</a></div></section></main>;

  const effectiveTailoringUsage = tailoringUsage ?? scan.usage?.tailoring;
  const remainingTailoring = typeof effectiveTailoringUsage === 'number' ? Math.max(0, 3 - effectiveTailoringUsage) : null;
  const noSafeSuggestions = tailoringOutcome === 'needs_more_detail';
  const alreadyMatched = tailoringOutcome === 'already_matched';
  const allowanceConfirmedUnused = Boolean(tailoringError && confirmedNoUseCodes.has(tailoringError.code));
  const statusCheckRequired = tailoringError?.code === 'resume_ai_outcome_recorded' || !allowanceConfirmedUnused;
  const failureCopy = tailoringError ? tailoringFailureCopy(tailoringError) : null;
  const showPrimaryTailoringAction = !showJobDescription && !tailoringOutcome && !tailoringError && !tailoringRetrying && !tailoringQuotaExhausted;
  const supportedItems = showAllSupported ? grouped.supported : grouped.supported.slice(0, 3);
  const allowanceText = remainingTailoring === null ? 'Tailoring allowance is confirmed before generation' : `${remainingTailoring} of 3 tailoring uses remaining`;
  const compactAllowanceText = remainingTailoring === null ? 'Ready to tailor' : `Ready to tailor · ${remainingTailoring} remaining`;
  return <main id="main" className="resume-v5-page"><div className="shell resume-v5-scan">
    <header className="resume-v5-scan-header"><div><p className="resume-v5-kicker">ATS scan evidence</p><h1>{scan.fileName || 'Resume scan'}</h1><p>Requirements mapped to traceable resume evidence.</p></div><Link className="btn btn-secondary" href="/ats-resume-checker">New scan</Link></header>
    {error && <div className="resume-v5-alert is-error" role="alert"><strong>{error.status === 409 ? 'Deletion is temporarily blocked' : error.status === 403 ? 'Access denied' : 'Action failed'}</strong><span>{error.message}</span></div>}
    <section className="resume-v5-document-row"><div className="resume-v5-doc-icon" aria-hidden="true">▤</div><div><span className="resume-v5-overline">Document</span><strong>{scan.fileName || 'Private resume'}</strong><small>PDF or DOCX · 10 MB maximum</small></div><span className="resume-v5-status">Analysis complete</span></section>
    <div className="resume-v5-scan-summary"><section className="resume-v5-target"><div><p className="resume-v5-overline">Target context</p><h2>{scan.jobTitle || 'No target job description provided'}</h2></div><span className="resume-v5-status">{scan.jobDescriptionStatus === 'AVAILABLE' ? 'Active' : 'General'}</span><p>{scan.jobDescriptionStatus === 'AVAILABLE' ? 'Requirements are mapped against source evidence below.' : 'JD-specific matching is unavailable. General readability and evidence diagnostics remain available.'}</p></section>{typeof scan.diagnosticScore === 'number' && <section className="resume-v5-score" aria-label={`Semantic evidence match ${scan.diagnosticScore} percent`}><strong>{scan.diagnosticScore}<span>%</span></strong><b>Semantic evidence match</b><p>Diagnostic analysis—not an official employer ATS score.</p></section>}</div>
    {scan.issues?.length ? <section className="resume-v5-priorities"><div className="resume-v5-section-heading"><p className="resume-v5-overline">Priority diagnostics</p><h2>What to review first</h2></div><div>{scan.issues.map((issue) => <article key={issue.id} className={`resume-v5-issue ${issue.priority}`}><span>{issue.priority}</span><div><h3>{issue.title}</h3><p>{issue.detail}</p></div></article>)}</div></section> : null}
    <section className="resume-v5-health" aria-labelledby="resume-health-title">
      <div className="resume-v5-section-heading"><div><p className="resume-v5-overline">General resume review</p><h2 id="resume-health-title">Your parsed resume and evidence-backed review</h2></div><p>This review works without a job description and does not change your ATS result, usage, JD, tailoring, versions, or exports.</p></div>
      {!health && !healthError ? <div className="resume-v5-health-state" aria-live="polite"><div className="resume-spinner"/><div><strong>Checking concrete semantic risks…</strong><p>The existing ATS result remains available while the independent review completes.</p></div></div> : null}
      {healthError ? <div className="resume-v5-alert is-info" role="status"><strong>Resume Health is temporarily unavailable</strong><span>The ATS result above is unaffected. No scan or tailoring use was deducted.</span><button className="btn btn-secondary" type="button" onClick={() => { setHealthError(null); void loadHealth(); }}>Try Resume Health again</button></div> : null}
      {health ? <>
        <div className="resume-v5-health-read"><div><span aria-hidden="true">✓</span><div><strong>Resume successfully read</strong><p>The details below come from the parsed contents of this document—not its file name.</p></div></div><div className="resume-v5-health-metrics"><div><strong>{health.snapshot.metrics.wordCount}</strong><small>Words read</small></div><div><strong>{health.snapshot.metrics.bulletCount}</strong><small>Bullets</small></div><div><strong>{health.snapshot.metrics.quantifiedStatementCount}</strong><small>Quantified bullets</small></div><div><strong>{health.snapshot.metrics.datedEntryCount}</strong><small>Dated entries</small></div></div>{health.snapshot.sections.length ? <div className="resume-v5-health-sections"><strong>Sections recognized</strong><div>{health.snapshot.sections.map((section) => <span key={section}>{section}</span>)}</div></div> : null}{health.snapshot.highlights.length ? <div className="resume-v5-health-highlights"><strong>Resume evidence preview</strong>{health.snapshot.highlights.map((highlight, index) => <blockquote key={`${index}:${highlight}`}>{highlight}</blockquote>)}</div> : null}</div>
        {health.snapshot.strengths.length ? <div className="resume-v5-health-strengths"><h3>What is already working</h3><div>{health.snapshot.strengths.map((strength) => <article key={strength.code}><span aria-hidden="true">✓</span><div><strong>{strength.title}</strong><p>{strength.detail}</p><details><summary>Source evidence</summary>{strength.evidence.map((quote, index) => <blockquote key={`${strength.code}:${index}`}>{quote}</blockquote>)}</details></div></article>)}</div></div> : null}
        {health.summary.total ? <div className="resume-v5-health-summary"><div><small>Improvement findings</small><strong>{health.summary.total}</strong></div><div><small>High</small><strong>{health.summary.high}</strong></div><div><small>Medium</small><strong>{health.summary.medium}</strong></div><div><small>Low</small><strong>{health.summary.low}</strong></div></div> : null}
        <div className={`resume-v5-health-context ${health.hasJobDescription ? 'has-target' : 'no-target'}`}><strong>{health.hasJobDescription ? 'Target context included' : 'No target job description'}</strong><p>{health.targetContext.message}</p></div>
        {health.aiStatus === 'not_requested' ? <div className="resume-v5-health-ai"><div><strong>Detailed AI resume review</strong><p>Only selected non-contact resume excerpts{health.hasJobDescription ? ' and extracted JD requirements' : ''} are sent to DeepSeek after you choose this action. Your full document is not sent, no unsupported facts may be added, and no usage is deducted.</p></div><button className="btn btn-secondary" type="button" disabled={healthAiRunning} onClick={() => void runHealthAi()}>{healthAiRunning ? 'Analyzing…' : 'Analyze my resume in detail'}</button></div> : null}
        {health.aiStatus === 'ready' ? <p className="resume-v5-health-ai-complete">AI evidence review included · every AI finding is checked against an exact supplied excerpt.</p> : null}
        {health.status === 'partial' ? <div className="resume-v5-alert is-info" role="status"><strong>Deterministic review complete</strong><span>AI semantic review was unavailable or invalid, so only locally supported findings are shown. The ATS result is unaffected.</span><button className="btn btn-secondary" type="button" disabled={healthAiRunning} onClick={() => void runHealthAi()}>{healthAiRunning ? 'Retrying…' : 'Retry optional AI review'}</button></div> : null}
        {health.findings.length ? <div className="resume-v5-health-findings"><h3>What to improve</h3>{health.findings.map((finding) => <article key={finding.id} className={`resume-v5-health-finding ${finding.severity}`}><header><span>{finding.severity}</span><small>{finding.source === 'ai' ? 'AI · evidence checked' : 'Deterministic rule'}</small></header><h3>{finding.title}</h3><p>{finding.detail}</p>{finding.evidence.length ? <details><summary>Source evidence</summary>{finding.evidence.map((quote, index) => <blockquote key={`${finding.id}:${index}`}>{quote}</blockquote>)}</details> : null}</article>)}</div> : health.status === 'analyzing' ? <div className="resume-v5-health-state" role="status"><div className="resume-spinner"/><p>Independent review is still processing.</p></div> : <div className="resume-v5-health-empty"><strong>No concrete problem was supported</strong><p>Your parsed content and strengths are still shown above. This is not a truth check or employer ATS score.</p></div>}
      </> : null}
    </section>
    <section id={scan.jobDescriptionStatus === 'AVAILABLE' ? 'resume-evidence-map' : undefined} className="resume-v5-map"><div className="resume-v5-section-heading"><div><p className="resume-v5-overline">{scan.jobDescriptionStatus === 'AVAILABLE' ? 'Job match Evidence Map' : 'Target role'}</p><h2>{scan.jobDescriptionStatus === 'AVAILABLE' ? 'Target requirements and resume evidence' : 'Add a target role when you are ready to compare'}</h2></div><p>{scan.jobDescriptionStatus === 'AVAILABLE' ? 'Each requirement shows the matching resume evidence and why it was classified. Missing evidence can ask for facts—it cannot create a claim.' : 'General resume review is complete above. Job-specific matching starts only after you add a job description.'}</p></div>
      {noSafeSuggestions || alreadyMatched ? <div ref={tailoringFeedbackRef} tabIndex={-1} className="resume-v5-alert is-info resume-v5-scan-tailoring-status" role="status"><strong>{noSafeSuggestions ? 'No source-backed rewrites were generated' : 'Your resume already supports this target well'}</strong><span>{noSafeSuggestions ? 'No wording changes were saved. Your current resume and job description remain ready for another generation attempt.' : 'No useful rewrite was saved because the current resume already supports the target requirements clearly.'}</span><small>No tailoring use was deducted{remainingTailoring === null ? '.' : ` · ${remainingTailoring} of 3 remaining.`}</small><div className="resume-v5-actions">{noSafeSuggestions ? <button className="btn btn-primary" onClick={() => { setTailoringOutcome(undefined); void startTailoring(); }}>Try generation again</button> : <a className="btn btn-primary" href="#resume-evidence-map">Review Evidence Map</a>}<button className="btn btn-secondary" onClick={() => { setShowJobDescription(true); setTailoringOutcome(undefined); }}>Edit job description</button></div></div> : null}
      {tailoringRetrying ? <div ref={tailoringFeedbackRef} tabIndex={-1} className="resume-v5-alert is-info resume-v5-generation-error" role="status" aria-live="polite"><strong>Generating and validating your draft</strong><span>We’re retrying against the supported resume evidence. This may take a moment.</span><small>No use is deducted unless validated suggestions are saved.</small><div className="resume-v5-actions"><button className="btn btn-primary" disabled>Generating and validating…</button></div></div> : null}
      {tailoringError ? <div ref={tailoringFeedbackRef} tabIndex={-1} className="resume-v5-alert is-error resume-v5-generation-error" role="alert"><strong>{failureCopy?.title}</strong><span>{failureCopy?.detail}</span><details className="resume-v5-technical-details"><summary>Technical details</summary><span>Error type: {tailoringError.code}</span></details><small>{allowanceConfirmedUnused ? `No use deducted${remainingTailoring === null ? '.' : ` · ${remainingTailoring} of 3 remaining.`}` : 'Usage could not be confirmed. Check the latest status before retrying.'}</small><div className="resume-v5-actions">{statusCheckRequired ? <button className="btn btn-primary" disabled={tailoringBusy === 'status'} onClick={() => void checkLatestStatus()}>{tailoringBusy === 'status' ? 'Checking latest status…' : 'Check latest status'}</button> : <button className="btn btn-primary" disabled={tailoringBusy === 'start'} onClick={() => void startTailoring()}>{tailoringBusy === 'start' ? 'Generating and validating…' : 'Try generation again'}</button>}<button className="btn btn-secondary" aria-expanded={showJobDescription} aria-controls="scan-jd-form" onClick={() => setShowJobDescription(true)}>Edit job description</button></div></div> : null}
      {tailoringQuotaExhausted ? <div className="resume-v5-alert is-info resume-v5-scan-tailoring-status" role="status"><strong>No tailoring uses remain</strong><span>Your ATS scan result remains available. This Pack includes 3 finite tailoring uses.</span><small>3 / 3 tailoring uses used.</small></div> : null}
      {showJobDescription ? <section id="scan-jd-form" className="resume-v5-jd-recovery resume-v5-inline-jd" aria-labelledby="scan-jd-title"><div><p className="resume-v5-overline">Target context</p><h3 id="scan-jd-title">{scan.jobDescriptionStatus === 'AVAILABLE' ? 'Replace the target job description' : 'Add the target job description'}</h3><p>Paste the complete role description. Your ATS result remains available, and saving the JD does not use another scan or tailoring use.</p></div><label htmlFor="scan-job-description">Target job description</label><textarea ref={jobDescriptionRef} id="scan-job-description" value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} maxLength={50000} rows={9} placeholder="Paste the responsibilities, qualifications, and requirements for the role…"/><div className="resume-v5-jd-actions"><small>{jobDescription.length.toLocaleString()} / 50,000 characters</small><div className="resume-v5-actions"><button className="btn btn-quiet" onClick={() => { setShowJobDescription(false); setJobDescription(''); }}>Cancel</button><button className="btn btn-primary" disabled={tailoringBusy === 'jd' || !jobDescription.trim()} onClick={() => void startTailoring(true)}>{tailoringBusy === 'jd' ? 'Saving and generating…' : 'Save JD and generate suggestions'}</button></div></div><p className="resume-v5-no-charge">✓ A tailoring use is counted only after validated suggestions are saved.</p></section> : null}
      {showPrimaryTailoringAction ? <div ref={tailoringActionRef} className={`resume-v5-map-action${scan.jobDescriptionStatus === 'AVAILABLE' ? '' : ' no-target'}`}>{tailoringReady ? <button className="btn btn-primary" onClick={() => router.push(`/ats-resume-checker/scan/${encodeURIComponent(scanId)}/tailor`)}>Review tailored suggestions</button> : scan.jobDescriptionStatus === 'AVAILABLE' ? <><div className="resume-v5-map-action-copy"><strong>Ready to tailor your resume</strong><p>We’ll improve wording using only facts already supported by your resume. Requirements without evidence will not be added.</p><small>{allowanceText}</small></div><div className="resume-v5-actions"><button className="btn btn-primary" disabled={tailoringBusy === 'start' || remainingTailoring === 0} onClick={() => void startTailoring()}>{tailoringBusy === 'start' ? 'Generating and validating…' : remainingTailoring === 0 ? 'No tailoring uses remain' : 'Generate tailored resume'}</button><button className="btn btn-secondary" onClick={() => setShowJobDescription(true)}>Edit job description</button></div></> : <><div className="resume-v5-map-action-copy"><strong>Job matching starts after you add a target role</strong><p>No empty match categories are shown because there are no JD requirements to compare yet.</p></div><button className="btn btn-primary" aria-expanded={showJobDescription} aria-controls="scan-jd-form" onClick={() => setShowJobDescription(true)}>Add a job description to tailor <span aria-hidden="true">→</span></button></>}</div> : null}
      <div data-testid="resume-tailoring-compact-action" className="resume-v5-map-action-compact" hidden={!showCompactAction || !showPrimaryTailoringAction || tailoringReady || scan.jobDescriptionStatus !== 'AVAILABLE'}><strong>{compactAllowanceText}</strong><button className="btn btn-primary" disabled={tailoringBusy === 'start' || remainingTailoring === 0} onClick={() => void startTailoring()}>{tailoringBusy === 'start' ? 'Generating and validating…' : remainingTailoring === 0 ? 'No tailoring uses remain' : 'Generate tailored resume'}</button></div>
      {scan.jobDescriptionStatus === 'AVAILABLE' ? <div className="resume-v5-evidence-grid">{evidenceOrder.map((state) => {
        const items = state === 'supported' ? supportedItems : grouped[state];
        const hasItems = grouped[state].length > 0;
        return <details key={state} open={hasItems && expandedEvidence[state]} onToggle={(event) => { const next = event.currentTarget.open; setExpandedEvidence((current) => current[state] === next ? current : { ...current, [state]: next }); }} className={`resume-v5-evidence-column ${state}${hasItems ? '' : ' is-empty'}`}><summary><span><i aria-hidden="true">{evidenceMeta[state].icon}</i>{evidenceMeta[state].label}</span><strong>{grouped[state].length}</strong></summary>{hasItems ? <div id={state === 'supported' ? 'resume-supported-evidence' : undefined}>{state === 'missing_evidence' ? <p className="resume-v5-evidence-boundary">Will not be added</p> : null}{items.map((item) => <article key={item.id}><h3>{item.label}</h3><p>{item.rationale}</p>{item.resumeSpanIds?.length ? <small>Source spans: {item.resumeSpanIds.join(', ')}</small> : <small>No source span returned</small>}</article>)}{state === 'supported' && grouped.supported.length > 3 ? <div className="resume-v5-evidence-more"><small>Showing {showAllSupported ? grouped.supported.length : 3} of {grouped.supported.length}</small><button type="button" aria-expanded={showAllSupported} aria-controls="resume-supported-evidence" aria-label={showAllSupported ? 'Show fewer supported requirements' : `View all ${grouped.supported.length} supported requirements`} onClick={() => setShowAllSupported((current) => !current)}>{showAllSupported ? 'Show less' : `View all ${grouped.supported.length}`}</button></div> : null}</div> : null}</details>;
      })}</div> : null}
    </section>
    <div className="resume-v5-bottom-grid"><section className="resume-v5-ledger resume-v5-panel"><div className="resume-v5-panel-title"><h2>Usage Ledger</h2><span>▤</span></div><div className="resume-v5-ledger-row"><span>ATS scans used</span><strong>{scan.usage?.atsScans ?? '—'} / {scan.usage?.atsScanLimit ?? 4}</strong></div><div className="resume-v5-ledger-row"><span>Tailoring</span><strong>{effectiveTailoringUsage ?? '—'} / 3</strong></div><div className="resume-v5-ledger-row"><span>Exports</span><strong>{scan.usage?.exports ?? '—'} / 5</strong></div><small>Each successful scan may use a different resume and an optional, different job description.</small></section><section className="resume-v5-danger"><p className="resume-v5-overline">Data management</p><h2>Delete private scan data</h2><p>Removes the source, JD, analysis, suggestions, versions, and exports from active access. A legal hold or active export may return a 409 conflict instead.</p>{confirmDelete ? <div className="resume-v5-delete-confirm"><strong>Delete scan data?</strong><span>This cannot be undone.</span><div className="resume-v5-actions"><button className="btn btn-secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>Cancel</button><button className="btn btn-danger" disabled={deleting} onClick={() => void deleteScan()}>{deleting ? 'Queuing deletion…' : 'Delete scan data'}</button></div></div> : <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>Delete scan data</button>}</section></div>
  </div></main>;
}
