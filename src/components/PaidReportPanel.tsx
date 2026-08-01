'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { trackCareerEvent } from '@/lib/analytics';
import { api, ApiError, type ReportJob } from '@/lib/api';

type ViewState = 'idle' | 'queued' | 'generating' | 'ready' | 'failed' | 'expired' | 'unauthorized';

function stateFromJob(job: ReportJob): ViewState {
  return job.status === 'queued' || job.status === 'generating' || job.status === 'ready' ? job.status : 'failed';
}

export function PaidReportPanel({ assessmentId, autoStart = false }: { assessmentId: string; autoStart?: boolean }) {
  const [state, setState] = useState<ViewState>('idle');
  const [jobId, setJobId] = useState('');
  const [message, setMessage] = useState('');
  const [reportUrl, setReportUrl] = useState('');
  const polling = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentAssessment = useRef(assessmentId);
  const autoStartedFor = useRef('');

  useEffect(() => {
    currentAssessment.current = assessmentId;
    if (polling.current) clearTimeout(polling.current);
    polling.current = null;
    setState('idle');
    setJobId('');
    setMessage('');
    setReportUrl('');
    return () => {
      currentAssessment.current = '';
      if (polling.current) clearTimeout(polling.current);
      polling.current = null;
    };
  }, [assessmentId]);

  function handleFailure(error: unknown) {
    const apiError = error instanceof ApiError
      ? error
      : error && typeof error === 'object' && 'status' in error && 'code' in error
        ? error as { status: number; code: string; message?: string }
        : null;
    if (apiError?.status === 403) {
      setState('unauthorized');
      setMessage('A paid entitlement is required for this report. Order status is verified by the secure service.');
    } else if (apiError && (apiError.status === 410 || apiError.code === 'report_expired')) {
      setState('expired');
      setMessage('This signed download link has expired. Generate a fresh secure download below.');
    } else {
      setState('failed');
      setMessage(error instanceof Error ? error.message : 'The report service could not complete this request.');
    }
  }

  async function poll(id: string, targetAssessment = assessmentId) {
    if (currentAssessment.current !== targetAssessment) return;
    try {
      const job = await api.getReportJob(id);
      if (currentAssessment.current !== targetAssessment) return;
      const next = stateFromJob(job);
      setState(next);
      setMessage(job.message || '');
      if (next === 'ready') {
        trackCareerEvent('report_ready', { assessment_id: targetAssessment });
      } else if (next === 'queued' || next === 'generating') {
        polling.current = setTimeout(() => void poll(id, targetAssessment), 2500);
      }
    } catch (error) {
      if (currentAssessment.current === targetAssessment) handleFailure(error);
    }
  }

  async function generate() {
    const targetAssessment = assessmentId;
    setMessage('');
    setState('queued');
    try {
      const job = await api.createReportJob(targetAssessment);
      if (currentAssessment.current !== targetAssessment) return;
      setJobId(job.id);
      const next = stateFromJob(job);
      setState(next);
      if (next === 'ready') trackCareerEvent('report_ready', { assessment_id: targetAssessment });
      else if (next === 'queued' || next === 'generating') polling.current = setTimeout(() => void poll(job.id, targetAssessment), 1000);
    } catch (error) {
      if (currentAssessment.current === targetAssessment) handleFailure(error);
    }
  }

  useEffect(() => {
    if (!autoStart || autoStartedFor.current === assessmentId) return;
    autoStartedFor.current = assessmentId;
    void generate();
    // This one-shot delivery action is keyed by the verified assessment only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessmentId, autoStart]);

  useEffect(() => {
    if (state !== 'ready' || reportUrl) return;
    const targetAssessment = assessmentId;
    let cancelled = false;
    void api.getReportDownload(targetAssessment, 'viewer').then((report) => {
      if (cancelled || currentAssessment.current !== targetAssessment) return;
      const separator = report.url.includes('?') ? '&' : '?';
      setReportUrl(`${report.url}${separator}view=inline`);
    }).catch(() => {
      if (!cancelled && currentAssessment.current === targetAssessment) {
        setMessage('The in-site viewer could not load. Your secure PDF download remains available.');
      }
    });
    return () => { cancelled = true; };
  }, [assessmentId, reportUrl, state]);

  async function retry() {
    if (!jobId) return void generate();
    const targetAssessment = assessmentId;
    setState('queued');
    setMessage('');
    try {
      const job = await api.retryReportJob(jobId);
      if (currentAssessment.current !== targetAssessment) return;
      setState(stateFromJob(job));
      polling.current = setTimeout(() => void poll(job.id, targetAssessment), 1000);
    } catch (error) {
      if (currentAssessment.current === targetAssessment) handleFailure(error);
    }
  }

  async function download() {
    const targetAssessment = assessmentId;
    setMessage('Preparing a signed download…');
    try {
      const report = await api.getReportDownload(targetAssessment);
      if (currentAssessment.current !== targetAssessment) return;
      trackCareerEvent('report_download', { assessment_id: targetAssessment });
      window.location.assign(report.url);
    } catch (error) {
      if (currentAssessment.current === targetAssessment) handleFailure(error);
    }
  }

  return (
    <section className="section">
      <div className="shell prose panel result-state">
        <h2>Paid AI report</h2>
        <p className="muted">Generation starts only after the backend confirms your paid entitlement. The browser never invents an order, entitlement, AI result, or download URL.</p>
        {(state === 'queued' || state === 'generating') && <p role="status">{state === 'queued' ? 'Your report is queued…' : 'Your report is being generated…'}</p>}
        {message && <p role="alert" className={state === 'failed' || state === 'expired' || state === 'unauthorized' ? 'error' : 'muted'}>{message}</p>}
        {state === 'ready' && <section className="report-viewer" aria-label="Complete paid report">
          <div className="report-viewer-heading"><div><span className="eyebrow">Paid result</span><h3>Your complete report</h3></div><p className="muted">Read every page here, or keep the secure PDF for offline use.</p></div>
          {reportUrl ? <iframe title="Complete AI Career Test report" src={reportUrl} referrerPolicy="no-referrer" /> : <p role="status">Loading your complete report…</p>}
        </section>}
        <div className="test-actions">
          {state === 'idle' && <button className="btn btn-primary" onClick={generate}>Generate my entitled report</button>}
          {state === 'ready' && <button className="btn btn-primary" onClick={download}>Download secure PDF</button>}
          {state === 'failed' && <button className="btn btn-primary" onClick={retry}>Retry report generation</button>}
          {state === 'expired' && <button className="btn btn-primary" onClick={download}>Try secure PDF download again</button>}
          {state === 'unauthorized' && <Link className="btn btn-primary" href="/pricing">View report options</Link>}
        </div>
        <p className="privacy-note">Signed PDF links expire after seven days. Unauthorized, expired, refunded, and revoked access are enforced by the backend.</p>
      </div>
    </section>
  );
}
