'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { type EvidenceState, type ResumeDeletion, type ResumeScan, resumeApi } from '@/lib/resume-api';

const evidenceLabels: Record<EvidenceState, string> = { supported: 'Supported', missing_wording: 'Missing wording', missing_evidence: 'Missing evidence', ambiguous: 'Ambiguous' };
const processing = new Set(['uploading', 'quarantined', 'parsing']);
function requestKey() { return crypto.randomUUID(); }

export function ResumeScanView({ scanId }: { scanId: string }) {
  const [scan, setScan] = useState<ResumeScan | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletion, setDeletion] = useState<ResumeDeletion | null>(null);

  const load = useCallback(async () => {
    try { setScan(await resumeApi.getScan(scanId)); setError(null); }
    catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('The scan could not be loaded.', 0, 'network_error')); }
  }, [scanId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!scan || !processing.has(scan.status)) return;
    const timer = window.setTimeout(() => void load(), 2200);
    return () => window.clearTimeout(timer);
  }, [scan, load]);

  const grouped = useMemo(() => Object.fromEntries((Object.keys(evidenceLabels) as EvidenceState[]).map((state) => [state, scan?.evidence?.filter((item) => item.state === state) ?? []])), [scan]);

  async function deleteScan() {
    setDeleting(true);
    try { setDeletion(await resumeApi.deleteScan(scanId, requestKey())); setConfirmDelete(false); setError(null); }
    catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('Deletion could not be queued.', 0, 'network_error')); }
    finally { setDeleting(false); }
  }

  if (deletion) return <main id="main" className="resume-main"><section className="shell resume-state panel"><p className="eyebrow">{deletion.status === 'completed' ? 'Deleted' : 'Deletion queued'}</p><h1>This scan has been deleted</h1><p className="muted">{deletion.status === 'completed' ? 'Private scan data has been removed from active access.' : 'Deletion is queued. This scan is no longer available while private objects are removed.'}</p><div className="resume-actions"><Link className="btn btn-primary" href="/ats-resume-checker">Start a new scan</Link></div></section></main>;

  if (error && !scan) {
    const deleted = error.status === 410;
    return <main id="main" className="resume-main"><section className="shell resume-state panel"><p className="eyebrow">{deleted ? '410 · deleted' : error.status === 403 ? 'Access denied' : 'Service state'}</p><h1>{deleted ? 'This scan has been deleted' : error.status === 403 ? 'This scan is not available to this account' : 'We could not load this private scan'}</h1><p className="muted">{error.message}</p><div className="resume-actions">{!deleted && <button className="btn btn-primary" onClick={() => void load()}>Try again</button>}<Link className="btn btn-secondary" href="/ats-resume-checker">Start a new scan</Link><a className="btn btn-quiet" href="mailto:support@aicareertest.work">Contact support</a></div></section></main>;
  }
  if (!scan) return <main id="main" className="resume-main"><section className="shell resume-state panel" aria-live="polite"><div className="resume-spinner"/><h1>Securely reading your scan…</h1><p className="muted">Access and ownership are being verified.</p></section></main>;
  if (processing.has(scan.status)) return <main id="main" className="resume-main"><section className="shell resume-state panel" aria-live="polite"><div className="resume-spinner"/><p className="eyebrow">{scan.status.replace('_', ' ')}</p><h1>Secure reading in progress</h1><p className="muted">The server is validating and parsing your private document. You can safely leave and return to this URL.</p></section></main>;
  if (scan.status === 'parse_failed') return <main id="main" className="resume-main"><section className="shell resume-state panel"><p className="eyebrow">Analysis failed</p><h1>We could not safely read this document</h1><p className="muted">{scan.message || 'The file may be damaged, encrypted, image-only, or outside the supported limits.'}</p><div className="resume-actions"><Link className="btn btn-primary" href="/ats-resume-checker">Retry with another file</Link><a className="btn btn-secondary" href="mailto:support@aicareertest.work">Contact support</a></div></section></main>;

  return (
    <main id="main" className="resume-main">
      <div className="shell resume-layout">
        <section className="resume-content">
          <div className="resume-title-row"><div><p className="eyebrow">Private scan evidence</p><h1>{scan.fileName || 'Resume scan'}</h1><p className="muted">Diagnostic evidence, not an official employer ATS score.</p></div>{typeof scan.diagnosticScore === 'number' && <div className="diagnostic-score" aria-label={`Diagnostic evidence match ${scan.diagnosticScore} percent`}><strong>{scan.diagnosticScore}%</strong><span>evidence match</span></div>}</div>
          {error && <div className="resume-alert resume-alert-error" role="alert"><strong>{error.status === 409 ? 'Deletion is temporarily blocked' : 'Action failed'}</strong><span>{error.message}</span></div>}
          <section className="resume-card"><div className="resume-card-heading"><div><p className="eyebrow">Target context</p><h2>{scan.jobTitle || 'No job description added'}</h2></div><span className="status-chip">{scan.jobDescriptionStatus || 'NOT_AVAILABLE_NO_JD'}</span></div><p>{scan.jobDescriptionStatus === 'AVAILABLE' ? 'Requirements are mapped against source evidence below.' : 'JD-specific matching is unavailable. General readability and evidence diagnostics remain available.'}</p></section>
          <section className="resume-card"><p className="eyebrow">Priority diagnostics</p><h2>What to review first</h2><div className="issue-list">{scan.issues?.length ? scan.issues.map((issue) => <article key={issue.id} className={`issue issue-${issue.priority}`}><span>{issue.priority}</span><div><h3>{issue.title}</h3><p>{issue.detail}</p></div></article>) : <p className="muted">No diagnostic issues were returned by the service.</p>}</div></section>
          <section className="resume-card"><p className="eyebrow">Evidence Map</p><h2>Requirements and source support</h2><p className="muted">Missing wording can be rewritten only from existing evidence. Missing evidence can only ask you for facts—it cannot create a claim.</p><div className="evidence-groups">{(Object.keys(evidenceLabels) as EvidenceState[]).map((state) => <details key={state} open className={`evidence-group evidence-${state}`}><summary><span>{evidenceLabels[state]}</span><strong>{grouped[state].length}</strong></summary><div>{grouped[state].length ? grouped[state].map((item) => <article key={item.id}><h3>{item.label}</h3><p>{item.rationale}</p>{item.resumeSpanIds?.length ? <small>Source spans: {item.resumeSpanIds.join(', ')}</small> : null}</article>) : <p className="muted">No items in this evidence class.</p>}</div></details>)}</div></section>
          <section className="resume-card danger-zone"><p className="eyebrow">Data management</p><h2>Delete private scan data</h2><p>Deletion removes the source, JD, analysis, suggestions, versions, and exports from active access. A server-side hold or export in progress may return a conflict instead.</p>{confirmDelete ? <div className="resume-alert"><strong>Delete this scan?</strong><span>This cannot be undone.</span><div className="resume-actions"><button className="btn btn-secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>Cancel</button><button className="btn btn-danger" disabled={deleting} onClick={() => void deleteScan()}>{deleting ? 'Queuing deletion…' : 'Delete scan data'}</button></div></div> : <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>Delete scan data</button>}</section>
        </section>
        <aside className="resume-sidebar"><div className="resume-card sticky-card"><p className="eyebrow">Next step</p><h2>Review traceable tailoring</h2><p>Requires an active Resume Direction Pack. Every suggestion must show source provenance before it can be accepted.</p><Link className="btn btn-primary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}/tailor`}>Start tailoring</Link><div className="usage-list"><span>Role / JD slot <strong>{scan.usage?.roleSlots ?? '—'} / {scan.usage?.roleSlotLimit ?? 1}</strong></span><span>Tailoring <strong>{scan.usage?.tailoring ?? '—'} / 3</strong></span><span>Re-scan <strong>{scan.usage?.rescans ?? '—'} / 3</strong></span><span>Export <strong>{scan.usage?.exports ?? '—'} / 5</strong></span></div></div></aside>
      </div>
    </main>
  );
}
