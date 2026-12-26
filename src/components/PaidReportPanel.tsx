'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { trackCareerEvent } from '@/lib/analytics';
import { api, ApiError, type ReportJob } from '@/lib/api';

type ViewState = 'idle' | 'queued' | 'generating' | 'ready' | 'failed' | 'expired' | 'unauthorized' | 'retired';

function stateFromJob(job: ReportJob): ViewState {
  return job.status === 'queued' || job.status === 'generating' || job.status === 'ready' ? job.status : 'failed';
}

export function PaidReportPanel({ assessmentId, autoStart = false, saved = false, showUpgrade = true }: { assessmentId: string; autoStart?: boolean; saved?: boolean; showUpgrade?: boolean }) {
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
    setState(saved ? 'ready' : 'idle');
    setJobId('');
    setMessage('');
    setReportUrl('');
    return () => {
      currentAssessment.current = '';
      if (polling.current) clearTimeout(polling.current);
      polling.current = null;
    };
  }, [assessmentId, saved]);

  function handleFailure(error: unknown) {
    const apiError = error instanceof ApiError
      ? error
      : error && typeof error === 'object' && 'status' in error && 'code' in error
        ? error as { status: number; code: string; message?: string }
        : null;
    if (apiError?.code === 'report_retention_expired') {
      setState('retired');
      setMessage('The PDF retention period ended. Your payment record is still available in My Reports.');
    } else if (apiError?.status === 403) {
      setState('unauthorized');
      setMessage('Full report access is available after purchase confirmation. Your free career snapshot remains available above.');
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
    if (saved || !autoStart || autoStartedFor.current === assessmentId) return;
    autoStartedFor.current = assessmentId;
    void generate();
    // This one-shot delivery action is keyed by the verified assessment only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessmentId, autoStart, saved]);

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
    <section className="section paid-report-section" aria-label="Complete paid report delivery">
      <div className="shell panel result-state paid-report-shell">
        <header className="paid-report-heading">
          <div>
            <span className="eyebrow">{state === 'unauthorized' ? 'Optional upgrade' : 'Paid report'}</span>
            <h2>{state === 'unauthorized' ? 'Go deeper with your Complete Career Report' : 'Your Complete Career Report'}</h2>
            <p className="muted">{state === 'unauthorized'
              ? 'This optional upgrade adds the reasoning behind your matches, your strengths and development areas, and clearer next steps.'
              : 'Your full career report is available here after your paid access is confirmed.'}</p>
          </div>
          {state === 'ready' && <span className="paid-report-status">Ready to read</span>}
        </header>
        {(state === 'queued' || state === 'generating') && <p role="status">{state === 'queued' ? 'Checking report access…' : 'Your report is being generated…'}</p>}
        {state === 'unauthorized' && <ul className="paid-report-benefits" aria-label="Complete report benefits">
          <li>Detailed career-match reasoning</li>
          <li>Strengths and development areas</li>
          <li>Personalized next steps</li>
          <li>Downloadable complete report</li>
        </ul>}
        {message && <p role={state === 'failed' || state === 'expired' ? 'alert' : 'status'} className={state === 'failed' || state === 'expired' ? 'error' : 'muted'}>{message}</p>}
        {state === 'ready' && <section className="report-viewer" aria-label="Complete paid report">
          <div className="report-viewer-heading">
            <div><span className="eyebrow">Secure report</span><h3>Read every page here</h3><p className="muted">Use the larger reader below, open it full screen, or keep the secure PDF for offline use.</p></div>
            <div className="report-viewer-actions">
              {reportUrl && <a className="btn btn-secondary" href={reportUrl} target="_blank" rel="noreferrer">Open full screen</a>}
              <button className="btn btn-primary" onClick={download}>Download secure PDF</button>
            </div>
          </div>
          {reportUrl ? <iframe title="Complete AI Career Test report" src={reportUrl} referrerPolicy="no-referrer" /> : <p role="status">Loading your complete report…</p>}
        </section>}
        {showUpgrade && state==='ready' && process.env.NEXT_PUBLIC_PRO_PREVIEW==='1' &&
          <Link href="/workspace?tab=membership" className="btn btn-secondary">Check my Career Pro offer</Link>}
        {showUpgrade && state === 'ready' && process.env.NEXT_PUBLIC_PRO_PREVIEW!=='1' && <aside className="paid-report-upgrade" aria-label="Resume Direction Pack upgrade">
          <div><strong>Want to turn this report into application materials?</strong><p>Eligible $9.99 report owners can pay $10 more within 30 days. Your account will verify the same user and assessment before checkout.</p></div>
          <Link className="btn btn-secondary" href="/workspace?tab=reports">Check $10 upgrade eligibility</Link>
        </aside>}
        {(state === 'idle' || state === 'failed' || state === 'expired' || state === 'retired' || state === 'unauthorized') && <div className="test-actions">
          {state === 'idle' && <button className="btn btn-primary" onClick={generate}>Generate my entitled report</button>}
          {state === 'failed' && <button className="btn btn-primary" onClick={retry}>Retry report generation</button>}
          {state === 'retired' && <Link href="/workspace?tab=reports">My Reports</Link>}
          {state === 'expired' && <button className="btn btn-primary" onClick={download}>Try secure PDF download again</button>}
          {state === 'unauthorized' && <Link className="btn btn-primary" href={`/pricing?assessment_id=${encodeURIComponent(assessmentId)}`}>View complete report options</Link>}
        </div>}
        {state !== 'unauthorized' && <p className="privacy-note">Secure PDF links expire after seven days. Refunded or revoked access is disabled automatically.</p>}
      </div>
    </section>
  );
}
