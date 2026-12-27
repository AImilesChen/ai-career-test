'use client';

import {ReviewWorkspace,includedExports} from './ReviewWorkspace';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { type ExportFormat, type ResumeExport, type ResumeExportStatus, type ResumeVersion, resumeApi } from '@/lib/resume-api';
import { RESUME_TEMPLATE_OPTIONS, type ResumeTemplate } from '@/lib/resume-templates';
import { ResumeTemplatePreview } from './ResumeTemplatePreview';
function requestKey() { return crypto.randomUUID(); }
const NO_DEDUCTION_EXPORT_ERRORS = new Set(['export_render_failed', 'export_storage_failed', 'export_finalization_failed']);
function confirmsNoExportDeduction(error: ApiError): boolean { return NO_DEDUCTION_EXPORT_ERRORS.has(error.code); }
function exportNeedsSupport(error: ApiError): boolean { return ['export_finalization_uncertain', 'export_storage_cleanup_uncertain', 'idempotency_resolution_required'].includes(error.code); }
function exportCanResume(error: ApiError): boolean { return ['network_error', 'timeout', 'idempotency_in_progress', 'idempotency_lease_lost'].includes(error.code); }
const templates = RESUME_TEMPLATE_OPTIONS;
type TemplateFilter = 'professional' | 'leadership' | 'technical' | 'early-career' | 'all';
const templateFilters: ReadonlyArray<{ key: TemplateFilter; label: string }> = [
  { key: 'professional', label: 'Professional' },
  { key: 'leadership', label: 'Leadership' },
  { key: 'technical', label: 'Technical' },
  { key: 'early-career', label: 'Early career' },
  { key: 'all', label: 'All' },
];
const templateCategories: Record<ResumeTemplate, Exclude<TemplateFilter, 'all'>> = {
  modern: 'professional', classic: 'professional', minimal: 'professional', 'contemporary-clean': 'professional',
  executive: 'leadership', 'sales-impact': 'leadership',
  tech: 'technical', 'project-portfolio': 'technical', 'one-page-focus': 'technical',
  'career-switcher': 'early-career', graduate: 'early-career', 'academic-research': 'early-career',
};

function ExportState({ result }: { result: ResumeExport }) {
  if (result.status === 'ready' && result.url) return <div className="resume-v5-export-state success" role="status"><span aria-hidden="true">✓</span><div><strong>Processing complete</strong><p>Your authorized, time-limited file is ready.</p><a className="btn btn-primary" href={result.url} rel="noopener noreferrer">Open authorized download</a>{result.expiresAt && <small>Expires: {result.expiresAt}</small>}</div></div>;
  const copy = result.status === 'queued' ? ['Export queued', 'The server accepted this export. No download is available until it returns a ready handle.'] : result.status === 'expired' ? ['Link expired', result.message || 'This authorized download is no longer available. Create a new export if quota and access permit.'] : result.status === 'revoked' ? ['Access revoked', result.message || 'The export is unavailable because Pack access was refunded or revoked.'] : ['Processing failed', result.message || 'The deterministic renderer could not create this file.'];
  return <div className={`resume-v5-export-state ${result.status}`} role="status"><span aria-hidden="true">{result.status === 'queued' ? '…' : result.status === 'expired' ? '◷' : result.status === 'revoked' ? '⊘' : '!'}</span><div><strong>{copy[0]}</strong><p>{copy[1]}</p>{result.status === 'revoked' && <a href="mailto:support@aicareertest.work">Contact support</a>}</div></div>;
}

export function VersionExportView({ scanId, versionId }: { scanId: string; versionId: string }) {
  const [version, setVersion] = useState<ResumeVersion | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [checkedScore,showScore]=useState<number>();
  const [format,pickFormat]=useState<ExportFormat>('pdf');
  const [template, setTemplate] = useState<ResumeTemplate>('modern');
  const [templateBrowserOpen, setTemplateBrowserOpen] = useState(false);
  const [templateFilter, setTemplateFilter] = useState<TemplateFilter>('professional');
  const [busy, setBusy] = useState('');
  const [exportErrors, setExportErrors] = useState<Partial<Record<ExportFormat, ApiError>>>({});
  const [exportRecoveries, setExportRecoveries] = useState<Partial<Record<ExportFormat, ResumeExportStatus>>>({});
  const [exportRequestIds, setExportRequestIds] = useState<Partial<Record<ExportFormat, string>>>({});
  const [checkingFormat, setCheckingFormat] = useState<ExportFormat | null>(null);
  const [exportResults, setExportResults] = useState<Partial<Record<ExportFormat, ResumeExport>>>({});
  const templateBrowserRef = useRef<HTMLDivElement>(null);
  const templateTriggerRef = useRef<HTMLButtonElement | null>(null);
  const exportRequestKeys = useRef<Partial<Record<ExportFormat, { template: ResumeTemplate; key: string }>>>({});
  const load = useCallback(async () => { try { setVersion(await resumeApi.getVersion(versionId)); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('The version could not be loaded.', 0, 'network_error')); } }, [versionId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!templateBrowserOpen) return;
    if (typeof templateBrowserRef.current?.scrollIntoView === 'function') templateBrowserRef.current.scrollIntoView({ block: 'center' });
    templateBrowserRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [templateBrowserOpen]);
  function selectTemplate(nextTemplate: ResumeTemplate) {
    setTemplate(nextTemplate);
    setTemplateBrowserOpen(false);
    setExportErrors({});
    setExportRecoveries({});
    setExportRequestIds({});
    setExportResults({});
    exportRequestKeys.current = {};
    requestAnimationFrame(() => templateTriggerRef.current?.focus());
  }
  function openTemplateBrowser(trigger: HTMLButtonElement) { templateTriggerRef.current = trigger; setTemplateBrowserOpen(true); }
  async function rescan() { setBusy('rescan'); try { const result = await resumeApi.rescanVersion(versionId, requestKey()); showScore(result.reviewScore); setVersion((current) => current ? { ...current, ...result, sourceText: result.sourceText ?? current.sourceText, acceptedText: result.acceptedText ?? current.acceptedText } : result); setError(null); } catch (caught) { setError(caught instanceof ApiError ? caught : new ApiError('Re-scan failed.', 0, 'network_error')); } finally { setBusy(''); } }
  async function recoverExport(format: ExportFormat, idempotencyKey: string, originalError?: ApiError) {
    setCheckingFormat(format);
    try {
      const recovery = await resumeApi.getExportStatus(versionId, template, format, idempotencyKey);
      setExportRecoveries((current) => ({ ...current, [format]: recovery }));
      if (recovery.state === 'ready' && recovery.result) {
        setExportResults((current) => ({ ...current, [format]: recovery.result }));
        setExportErrors((current) => ({ ...current, [format]: undefined }));
        delete exportRequestKeys.current[format];
        setExportRequestIds((current) => ({ ...current, [format]: undefined }));
        try {
          const refreshed = await resumeApi.getVersion(versionId);
          setVersion((current) => current ? { ...current, ...refreshed, sourceText: refreshed.sourceText ?? current.sourceText, acceptedText: refreshed.acceptedText ?? current.acceptedText } : refreshed);
        } catch { /* The recovered file remains available; usage can refresh on reload. */ }
      } else if (originalError && recovery.errorCode) {
        setExportErrors((current) => ({ ...current, [format]: new ApiError(recovery.message || originalError.message, originalError.status, recovery.errorCode!) }));
      }
    } catch { /* Keep the original error and request ID visible if confirmation is unavailable. */ }
    finally { setCheckingFormat(null); }
  }
  async function create(format: ExportFormat) {
    const pending = exportRequestKeys.current[format];
    const idempotencyKey = pending?.template === template ? pending.key : requestKey();
    exportRequestKeys.current[format] = { template, key: idempotencyKey };
    setExportRequestIds((current) => ({ ...current, [format]: idempotencyKey }));
    setBusy(format);
    setExportResults((current) => ({ ...current, [format]: undefined }));
    setExportErrors((current) => ({ ...current, [format]: undefined }));
    setExportRecoveries((current) => ({ ...current, [format]: undefined }));
    try {
      const result = await resumeApi.createExport(versionId, template, format, idempotencyKey);
      delete exportRequestKeys.current[format];
      setExportRequestIds((current) => ({ ...current, [format]: undefined }));
      setExportResults((current) => ({ ...current, [format]: result }));
      try {
        const refreshed = await resumeApi.getVersion(versionId);
        setVersion((current) => current ? { ...current, ...refreshed, sourceText: refreshed.sourceText ?? current.sourceText, acceptedText: refreshed.acceptedText ?? current.acceptedText } : refreshed);
      } catch { /* The export handle remains valid; usage refresh can recover on reload. */ }
    } catch (caught) {
      const failure = caught instanceof ApiError ? caught : new ApiError('Export failed.', 0, 'network_error');
      setExportErrors((current) => ({ ...current, [format]: failure }));
      if (failure.status >= 500 || ['request_failed', 'network_error', 'timeout', 'idempotency_in_progress', 'idempotency_resolution_required'].includes(failure.code)) {
        await recoverExport(format, idempotencyKey, failure);
      }
    } finally {
      setBusy('');
    }
  }

  if (error && !version) { const revoked = error.status === 403 || error.code.includes('revoked'); const deleted = error.status === 410 || error.code === 'deleted'; return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-locked"><span className="resume-v5-state-icon">{revoked ? '⊘' : deleted ? '×' : '!'}</span><p className="resume-v5-overline">{revoked ? 'Entitlement revoked' : deleted ? 'Version deleted' : error.status === 409 ? '409 · version conflict' : 'Export unavailable'}</p><h1>This resume version is not available</h1><p>{error.message}</p><div className="resume-v5-actions"><Link className="btn btn-secondary" href={`/ats-resume-checker/scan/${encodeURIComponent(scanId)}`}>Back to scan</Link><a className="btn btn-quiet" href="mailto:support@aicareertest.work">Contact support</a></div></section></main>; }
  if (!version) return <main id="main" className="resume-v5-page"><section className="resume-v5-state" aria-live="polite"><div className="resume-spinner"/><h1>Verifying version access…</h1><p>Version content stays hidden until ownership is confirmed.</p></section></main>;
  if (version.status === 'entitlement_revoked') return <main id="main" className="resume-v5-page"><section className="resume-v5-state is-locked"><span className="resume-v5-state-icon">⊘</span><p className="resume-v5-overline">Access revoked</p><h1>This resume version is not available</h1><p>Pack access was refunded or revoked. Re-scan and export actions are disabled.</p><a className="btn btn-secondary" href="mailto:support@aicareertest.work">Contact support</a></section></main>;

  const selectedTemplate = templates.find((item) => item.key === template) ?? templates[0];
  const visibleTemplates = templateFilter === 'all' ? templates : templates.filter((item) => templateCategories[item.key] === templateFilter);

  const failures=<>          {(['pdf', 'docx'] as const).map((format) => {
            const exportError = exportErrors[format];
            if (!exportError) return null;
            const recovery = exportRecoveries[format];
            const requestId = exportRequestIds[format] || 'Unavailable';
            const message = recovery?.message || (confirmsNoExportDeduction(exportError) ? `No export use was deducted. ${exportError.message}` : exportNeedsSupport(exportError) ? `Export status could not be confirmed. Do not start another export. ${exportError.message}` : exportCanResume(exportError) ? `Export status could not be confirmed. Do not retry until status can be confirmed. ${exportError.message}` : `The export request was rejected. ${exportError.message}`);
            const canRetry = recovery ? recovery.retryAllowed : confirmsNoExportDeduction(exportError);
            return <div className="resume-v5-export-error" role="alert" key={`${format}-error`}>
              <strong>{format.toUpperCase()} download failed</strong>
              <span>{message}</span>
              <span>Error category: {recovery?.errorCode || exportError.code}</span>
              <span>Request ID: {requestId}</span>
              {recovery && <><span>File: {recovery.fileGenerated ? 'generated' : 'not generated'}</span><span>Quota: {recovery.quotaDeducted ? 'deducted' : 'not deducted'}</span><span>Safe retry: {recovery.retryAllowed ? 'allowed' : recovery.state === 'processing' ? 'not yet allowed' : 'requires support'}</span></>}
              {exportNeedsSupport(exportError) || recovery?.state === 'needs_support' ? <a className="btn btn-secondary" href="mailto:support@aicareertest.work">Contact support</a> : canRetry ? <button className="btn btn-secondary" type="button" disabled={busy !== '' || checkingFormat !== null} onClick={() => void create(format)}>Retry {format.toUpperCase()}</button> : null}
              {(recovery?.state === 'processing' || (!recovery && exportCanResume(exportError))) && <button className="btn btn-secondary" type="button" disabled={checkingFormat !== null} onClick={() => void recoverExport(format, requestId)}>{checkingFormat === format ? `Checking ${format.toUpperCase()} status…` : `Check ${format.toUpperCase()} status`}</button>}
            </div>;
          })}
</>;
  if(version.usage?.exportLimit===includedExports && scanId===version.scanId){
    const result=exportResults[format];
    return <ReviewWorkspace id={scanId} preview={<ResumeTemplatePreview text={version.acceptedText || ''} template={template}/>}>
    <h2>Export resume</h2>
    <p>{version.acceptedCount??0} {version.acceptedCount===1?'edit':'edits'} accepted. Your original is unchanged.</p>
    <label>Template <select value={template} disabled={!!busy} onChange={e=>selectTemplate(e.target.value as ResumeTemplate)}>{templates.map(t=><option key={t.key} value={t.key}>{t.name}</option>)}</select></label>
    {(['pdf','docx'] as const).map(f=><label className="workFormat" key={f}><input type="radio" name="format" checked={format===f} disabled={!!busy} onChange={()=>pickFormat(f)}/><strong>{f.toUpperCase()}</strong><span>{f==='pdf'?'Ready to share':'Continue editing'}</span></label>)}
    {result?.status==='ready'&&result.url?<a className="primary wide" href={result.url} rel="noopener noreferrer">Download {format.toUpperCase()}</a>:!exportErrors[format]&&<button className="primary wide" disabled={!!busy||!!checkingFormat||result?.status==='queued'} onClick={()=>void create(format)}>{busy?'Preparing…':'Prepare download'}</button>}
    {result&&result.status!=='ready'&&<ExportState result={result}/>}
    {failures}
    <div className="workNav"><Link className="link" href={'/ats-resume-checker/scan/'+encodeURIComponent(scanId)+'/tailor'}>Back to edits</Link></div>
    <details><summary>Recheck this version</summary>
    {typeof checkedScore==='number'?<p role="status">Structure score · {checkedScore}/100</p>:<>
    <p>Uses one of the original scan’s rechecks.</p>
    <button className="outline" disabled={!!busy} onClick={()=>void rescan()}>{busy==='rescan'?'Checking…':'Recheck version'}</button>
    {error&&<p role="alert">{error.message}</p>}</>}</details>
    <details><summary>Original text</summary><div className="source">{version.sourceText}</div></details>
    </ReviewWorkspace>;
  }
  return <main id="main" className="resume-v5-page"><div className="shell resume-v5-version">
    <header className="resume-v5-work-header"><div><p className="resume-v5-kicker">Version &amp; export</p><h1>Review accepted changes</h1><p>Only explicit, traceable decisions appear in this version.</p></div><span className="resume-v5-status">{version.acceptedCount ?? 0} accepted edits</span></header>
    {error && <div className="resume-v5-alert is-error" role="alert"><strong>{error.status === 403 ? 'Access revoked' : error.status === 409 ? 'Usage conflict' : 'Action failed'}</strong><span>{error.message}</span></div>}
    <div className="resume-v5-version-grid">
      <aside className="resume-v5-version-rail">
        <section className="resume-v5-panel resume-v5-ledger"><div className="resume-v5-panel-title"><h2>Usage Ledger</h2><span>◈</span></div><strong className="resume-v5-usage-number">{version.usage?.atsScans ?? '—'} / {version.usage?.atsScanLimit ?? 4}</strong><p>ATS scans used</p><div className="resume-v5-ledger-row"><span>Exports used</span><strong>{version.usage?.exports ?? '—'}{version.usage?.exportLimit !== 2147483647 && <> / {version.usage?.exportLimit ?? 5}</>}</strong></div><small>{version.usage?.exportLimit === 2147483647 ? 'Scans reset each billing period. Exports are included.' : 'Usage totals do not automatically reset.'}</small></section>
        <section className="resume-v5-panel"><h2>Version history</h2><p>Current authorized version</p><label className="resume-v5-version-option"><input checked readOnly type="radio" /><span><strong>Approved edits</strong><small>Version {version.id}</small></span></label><div className="resume-v5-version-option"><span className="resume-v5-radio"/><span><strong>Original import</strong><small>Read-only source</small></span></div></section>
        <section className="resume-v5-panel resume-v5-template-picker">
          <h2>Resume template</h2>
          <div className="resume-v5-selected-template"><span aria-hidden="true">{selectedTemplate.icon}</span><div><strong>{selectedTemplate.name}</strong><small>{selectedTemplate.detail}</small></div></div>
          <button className="btn btn-secondary" type="button" aria-expanded={templateBrowserOpen} onClick={(event) => { templateTriggerRef.current = event.currentTarget; setTemplateBrowserOpen((open) => !open); }}>{templateBrowserOpen ? 'Close templates' : 'Change template'}</button>
          {templateBrowserOpen && <div ref={templateBrowserRef} className="resume-v5-template-browser" role="region" aria-label="Template browser">
            <div className="resume-v5-template-filters" aria-label="Template filters">{templateFilters.map((filter) => <button type="button" key={filter.key} className={templateFilter === filter.key ? 'selected' : ''} aria-pressed={templateFilter === filter.key} onClick={() => setTemplateFilter(filter.key)}>{filter.label}</button>)}</div>
            <div className="resume-v5-template-list" role="radiogroup" aria-label="Resume template">{visibleTemplates.map((item) => <label className={template === item.key ? 'selected' : ''} key={item.key}><input type="radio" name="template" value={item.key} checked={template === item.key} onChange={() => selectTemplate(item.key)} /><span aria-hidden="true">{item.icon}</span><strong>{item.name}</strong><small>{item.detail}</small></label>)}</div>
          </div>}
        </section>
      </aside>
      <section className="resume-v5-version-main">
        <section className="resume-v5-export-bar" aria-label="Export actions">
          <div className="resume-v5-export-summary"><span aria-hidden="true">{selectedTemplate.icon}</span><div><small>Current template</small><strong>{selectedTemplate.name}</strong><span>{version.usage?.exportLimit === 2147483647 ? 'Exports included' : <>{version.usage?.exports ?? '—'} / {version.usage?.exportLimit ?? 5} exports used</>}</span></div></div>
          <div className="resume-v5-export-buttons"><button className="btn btn-primary" disabled={busy !== ''} onClick={() => void create('pdf')}>{busy === 'pdf' ? 'Creating PDF…' : 'Download PDF'}</button><button className="btn btn-secondary" disabled={busy !== ''} onClick={() => void create('docx')}>{busy === 'docx' ? 'Creating DOCX…' : 'Download DOCX'}</button><button className="btn btn-quiet" type="button" onClick={(event) => openTemplateBrowser(event.currentTarget)}>Choose template</button></div>
          {failures}
        </section>
        {(['pdf', 'docx'] as const).map((format) => exportResults[format] && <div key={`${format}-result`} aria-label={`${format.toUpperCase()} export result`}><ExportState result={exportResults[format]!} /></div>)}
        <ResumeTemplatePreview text={version.acceptedText || ''} template={template} />
        <details className="resume-v5-compare"><summary><div><p className="resume-v5-overline">Revision comparison</p><h2>Original vs approved</h2></div><span>Open comparison</span></summary><div className="resume-v5-diff"><article><div><strong>Original import</strong><span>Source</span></div><pre>{version.sourceText || 'The service returned no original text for this version.'}</pre></article><article className="approved"><div><strong>Approved edits</strong><span>Current</span></div><pre>{version.acceptedText || 'No accepted version text was returned.'}</pre></article></div></details>
        <section className="resume-v5-rescan"><div><p className="resume-v5-overline">Re-scan</p><h2>Check the current accepted version</h2><p>Finite usage does not reset. Ownership and active Pack access are checked again.</p></div><button className="btn btn-secondary" disabled={busy !== ''} onClick={() => void rescan()}>{busy === 'rescan' ? 'Re-scanning…' : 'Re-scan version'}</button></section>
        <div className="resume-v5-private-note"><strong>Private processing</strong><p>Resume content stays in the private workflow and is not sent to public model training paths.</p></div>
      </section>
    </div>
  </div></main>;
}
