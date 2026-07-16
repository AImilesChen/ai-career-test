'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { trackCareerEvent } from '@/lib/analytics';
import { api, ApiError, type ReportJob } from '@/lib/api';

type ViewState = 'idle' | 'queued' | 'generating' | 'ready' | 'failed' | 'expired' | 'unauthorized';

function stateFromJob(job: ReportJob): ViewState {
  return job.status === 'queued' || job.status === 'generating' || job.status === 'ready' ? job.status : 'failed';
}

export function PaidReportPanel({ assessmentId, checkoutSessionId = '' }: { assessmentId: string; checkoutSessionId?: string }) {
  const [entitled, setEntitled] = useState<boolean | null>(null);
  const [state, setState] = useState<ViewState>('idle');
  const [jobId, setJobId] = useState('');
  const [job, setJob] = useState<ReportJob | null>(null);
  const [message, setMessage] = useState('');
  const polling = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    api.getReportEntitlement(assessmentId, checkoutSessionId || undefined)
      .then((result) => { if (active) setEntitled(result.entitled); })
      .catch(() => { if (active) setEntitled(false); });
    return () => {
      active = false;
      if (polling.current) clearTimeout(polling.current);
    };
  }, [assessmentId, checkoutSessionId]);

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

  async function poll(id: string) {
    try {
      const job = await api.getReportJob(id);
      const next = stateFromJob(job);
      setJob(job);
      setState(next);
      setMessage(job.message || '');
      if (next === 'ready') {
        trackCareerEvent('report_ready', { assessment_id: assessmentId });
      } else if (next === 'queued' || next === 'generating') {
        polling.current = setTimeout(() => void poll(id), 2500);
      }
    } catch (error) {
      handleFailure(error);
    }
  }

  async function generate() {
    setMessage('');
    setState('queued');
    try {
      const job = await api.createReportJob(assessmentId, checkoutSessionId || undefined);
      setJobId(job.id);
      setJob(job);
      const next = stateFromJob(job);
      setState(next);
      if (next === 'ready') trackCareerEvent('report_ready', { assessment_id: assessmentId });
      else if (next === 'queued' || next === 'generating') polling.current = setTimeout(() => void poll(job.id), 1000);
    } catch (error) {
      handleFailure(error);
    }
  }

  async function retry() {
    if (!jobId) return void generate();
    setState('queued');
    setMessage('');
    try {
      const job = await api.retryReportJob(jobId);
      setJob(job);
      setState(stateFromJob(job));
      polling.current = setTimeout(() => void poll(job.id), 1000);
    } catch (error) {
      handleFailure(error);
    }
  }

  async function resendEmail() {
    setMessage('Sending a fresh secure link…');
    try {
      await api.resendReport(assessmentId, checkoutSessionId || undefined);
      setJob((current) => current ? { ...current, deliveryStatus: 'sent', deliveryError: null } : current);
      setMessage('A fresh secure report link was sent to your Google account email.');
    } catch (error) {
      handleFailure(error);
    }
  }

  async function download() {
    setMessage('Preparing a signed download…');
    try {
      const report = await api.getReportDownload(assessmentId, checkoutSessionId || undefined);
      trackCareerEvent('report_download', { assessment_id: assessmentId });
      window.location.assign(report.url);
    } catch (error) {
      handleFailure(error);
    }
  }

  if (!entitled) return null;

  return (
    <section className="section">
      <div className="shell prose panel result-state">
        <h2>{job?.plan === 'resume' ? 'Resume Direction Pack' : 'Full Career Report'}</h2>
        <p className="muted">Generation starts only after the backend confirms your paid entitlement. The browser never invents an order, entitlement, AI result, or download URL.</p>
        {(state === 'queued' || state === 'generating') && <p role="status">{state === 'queued' ? 'Your report is queued…' : 'Your report is being generated…'}</p>}
        {message && <p role="alert" className={state === 'failed' || state === 'expired' || state === 'unauthorized' ? 'error' : 'muted'}>{message}</p>}
        <div className="test-actions">
          {state === 'idle' && <button className="btn btn-primary" onClick={generate}>Generate my entitled report</button>}
          {state === 'ready' && <button className="btn btn-primary" onClick={download}>Download secure PDF</button>}
          {state === 'ready' && job?.deliveryStatus !== 'sent' && <button className="btn btn-secondary" onClick={resendEmail}>Send report by email</button>}
          {state === 'failed' && <button className="btn btn-primary" onClick={retry}>Retry report generation</button>}
          {state === 'expired' && <button className="btn btn-primary" onClick={download}>Try secure PDF download again</button>}
          {state === 'unauthorized' && <Link className="btn btn-primary" href="/pricing">View report options</Link>}
        </div>
        {state === 'ready' && job && <p className="privacy-note">Email delivery: <strong>{job.deliveryStatus}</strong>{job.deliveryStatus === 'failed' ? '. Your PDF remains available; use the button above to retry email.' : ''}</p>}
        <p className="privacy-note">Signed PDF links expire after seven days. Unauthorized, expired, refunded, and revoked access are enforced by the backend.</p>
      </div>
    </section>
  );
}
