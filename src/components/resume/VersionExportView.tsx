'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { type ExportFormat, type ResumeExport, type ResumeVersion, type TemplateKey, resumeApi } from '@/lib/resume-api';
function requestKey() { return crypto.randomUUID(); }
const templates: { key: TemplateKey; name: string; icon: string; detail: string }[] = [{ key: 'modern', name: 'Modern', icon: '▥', detail: 'Clear hierarchy' }, { key: 'classic', name: 'Classic', icon: '▤', detail: 'Traditional type' }, { key: 'minimal', name: 'Minimal', icon: '≡', detail: 'Reduced ornament' }];

function ExportState({ result }: { result: ResumeExport }) {
  if (result.status === 'ready' && result.url) return <div className="resume-v5-export-state success" role="status"><span aria-hidden="true">✓</span><div><strong>Processing complete</strong><p>Your authorized, time-limited file is ready.</p><a className="btn btn-primary" href={result.url} rel="noopener noreferrer">Open authorized download</a>{result.expiresAt && <small>Expires: {result.expiresAt}</small>}</div></div>;
  const copy = result.status === 'queued' ? ['Export queued', 'The server accepted this export. No download is available until it returns a ready handle.'] : result.status === 'expired' ? ['Link expired', result.message || 'This authorized download is no longer available. Create a new export if quota and access permit.'] : result.status === 'revoked' ? ['Access revoked', result.message || 'The export is unavailable because Pack access was refunded or revoked.'] : ['Processing failed', result.message || 'The deterministic renderer could not create this file.'];
  return <div className={`resume-v5-export-state ${result.status}`} role="status"><span aria-hidden="true">{result.status === 'queued' ? '…' : result.status === 'expired' ? '◷' : result.status === 'revoked' ? '⊘' : '!'}</span><div><strong>{copy[0]}</strong><p>{copy[1]}</p>{result.status === 'revoked' && <a href="mailto:support@aicareertest.work">Contact support</a>}</div></div>;
}

export function VersionExportView({ scanId, versionId }: { scanId: string; versionId: string }) {
  const [version, setVersion] = useState<ResumeVersion | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [template, setTemplate] = useState<TemplateKey>('modern');
  const [busy, setBusy] = useState('');
  const [exportResult, setExportResult] = useState<ResumeExport | null>(null);
  const load = useCallback(async () => { try { setVersion(await resumeApi.getVersion(versionId)); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('The version could not be loaded.', 0, 'network_error')); } }, [versionId]);
  useEffect(() => { void load(); }, [load]);
  async function rescan() { setBusy('rescan'); try { const result = await resumeApi.rescanVersion(versionId, requestKey()); setVersion((current) => current ? { ...current, ...result, sourceText: result.sourceText ?? current.sourceText, acceptedText: result.acceptedText ?? current.acceptedText } : result); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('Re-scan failed.', 0, 'network_error')); } finally { setBusy(''); } }
  async function create(format: ExportFormat) { setBusy(format); setExportResult(null); try { setExportResult(await resumeApi.createExport(versionId, template, format, requestKey())); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('Export failed.', 0, 'network_error')); } finally { setBusy(''); } }

  if (error && !version) { const revoked = error.status === 403 || error.code.includes('revoked'); const deleted = error.status === 410 || error.code === 'deleted'; return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-locked"><span className="resume-v5-state-icon">{revoked ? '⊘' : deleted ? '×' : '!'}</span><p className="resume-v5-overline">{revoked ? 'Entitlement revoked' : deleted ? 'Version deleted' : error.status === 409 ? '409 · version conflict' : 'Export unavailable'}</p><h1>This resume version is not available</h1><p>{error.message}</p><div className="resume-v5-actions"><Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Back to scan</Link><a className="btn btn-quiet" href="mailto:support@aicareertest.work">Contact support</a></div></section></main>; }
  if (!version) return <main id="main" className="resume-v5-page"><section className="resume-v5-state" aria-live="polite"><div className="resume-spinner"/><h1>Verifying version access…</h1><p>Version content stays hidden until ownership is confirmed.</p></section></main>;
  if (version.status === 'entitlement_revoked') return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-locked"><span className="resume-v5-state-icon">⊘</span><p className="resume-v5-overline">Access revoked</p><h1>This resume version is not available</h1><p>Pack access was refunded or revoked. Re-scan and export actions are disabled.</p><a className="btn btn-secondary" href="mailto:support@aicareertest.work">Contact support</a></section></main>;

  return <main id="main" className="resume-v5-page"><div className="shell resume-v5-version">
    <header className="resume-v5-work-header"><div><p className="resume-v5-kicker">Version &amp; export</p><h1>Review accepted changes</h1><p>Only explicit, traceable decisions appear in this version.</p></div><span className="resume-v5-status">{version.acceptedCount ?? 0} accepted edits</span></header>
    {error && <div className="resume-v5-alert is-error" role="alert"><strong>{error.status === 403 ? 'Access revoked' : error.status === 409 ? 'Usage conflict' : 'Action failed'}</strong><span>{error.message}</span></div>}
    <div className="resume-v5-version-grid">
      <aside className="resume-v5-version-rail">
        <section className="resume-v5-panel resume-v5-ledger"><div className="resume-v5-panel-title"><h2>Usage Ledger</h2><span>◈</span></div><strong className="resume-v5-usage-number">{version.usage?.rescans ?? '—'} / 3</strong><p>Re-scans used</p><div className="resume-v5-ledger-row"><span>Exports used</span><strong>{version.usage?.exports ?? '—'} / 5</strong></div><small>Usage totals do not automatically reset.</small></section>
        <section className="resume-v5-panel"><h2>Version history</h2><p>Current authorized version</p><label className="resume-v5-version-option"><input checked readOnly type="radio" /><span><strong>Approved edits</strong><small>Version {version.id}</small></span></label><div className="resume-v5-version-option"><span className="resume-v5-radio"/><span><strong>Original import</strong><small>Read-only source</small></span></div></section>
        <section className="resume-v5-panel"><h2>Select template</h2><div className="resume-v5-template-list" role="radiogroup" aria-label="Resume template">{templates.map((item) => <label className={template === item.key ? 'selected' : ''} key={item.key}><input type="radio" name="template" value={item.key} checked={template === item.key} onChange={() => setTemplate(item.key)} /><span aria-hidden="true">{item.icon}</span><strong>{item.name}</strong><small>{item.detail}</small></label>)}</div></section>
        <section className="resume-v5-panel resume-v5-export-controls"><h2>Export</h2><button className="btn btn-primary" disabled={busy !== ''} onClick={() => void create('pdf')}>{busy === 'pdf' ? 'Creating PDF…' : 'Download PDF'}</button><button className="btn btn-secondary" disabled={busy !== ''} onClick={() => void create('docx')}>{busy === 'docx' ? 'Creating DOCX…' : 'Download DOCX'}</button><p>Files use deterministic formatting based on accepted data. No facts are invented.</p></section>
      </aside>
      <section className="resume-v5-version-main">
        {exportResult && <ExportState result={exportResult} />}
        <section className="resume-v5-compare"><header><div><p className="resume-v5-overline">Revision comparison</p><h2>Compare versions</h2></div><span>Original vs approved</span></header><div className="resume-v5-diff"><article><div><strong>Original import</strong><span>Source</span></div><pre>{version.sourceText || 'The service returned no original text for this version.'}</pre></article><article className="approved"><div><strong>Approved edits</strong><span>Current</span></div><pre>{version.acceptedText || 'No accepted version text was returned.'}</pre></article></div></section>
        <section className="resume-v5-rescan"><div><p className="resume-v5-overline">Re-scan</p><h2>Check the current accepted version</h2><p>Finite usage does not reset. Ownership and active Pack access are checked again.</p></div><button className="btn btn-secondary" disabled={busy !== ''} onClick={() => void rescan()}>{busy === 'rescan' ? 'Re-scanning…' : 'Re-scan version'}</button></section>
        <div className="resume-v5-private-note"><strong>Private processing</strong><p>Resume content stays in the private workflow and is not sent to public model training paths.</p></div>
      </section>
    </div>
  </div></main>;
}
