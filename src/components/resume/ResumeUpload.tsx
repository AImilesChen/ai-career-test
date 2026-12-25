'use client';

import Link from 'next/link';
import { scanCost, useScans } from './ScanAccess';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { resumeApi, validateResumeFile } from '@/lib/resume-api';
import { trackCareerEvent } from '@/lib/analytics';

function requestKey() { return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `resume-${Date.now()}`; }

export function ResumeUpload({ targetId = '' }: { targetId?: string }) {
  const router = useRouter();
  const access = useScans();
  const exhausted = Boolean(access && (access.paid ? access.remaining === 0 : !access.free));
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [jobDescription, setJobDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!targetId) return;
    let active = true;
    fetch('/v1/job-feed/saved', { credentials: 'same-origin' })
      .then(async (response) => response.ok ? response.json() : { items: [] })
      .then((value: { items?: Array<{ targetId?: string | null; description?: string }> }) => {
        const target = value.items?.find((item) => item.targetId === targetId);
        if (active && target?.description) setJobDescription(target.description.slice(0, 20_000));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [targetId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || exhausted) return;
    if (!file) { setError('Choose a PDF or DOCX file before starting.'); return; }
    const validation = validateResumeFile(file);
    if (validation) { setError(validation); return; }
    setBusy(true); setError('');
    trackCareerEvent('ats_scan_start', { source: 'ats_checker' });
    try {
      const scan = await resumeApi.createScan(file, jobDescription, requestKey());
      trackCareerEvent('ats_scan_complete', { source: 'ats_checker' });
      router.push(`/ats-resume-checker/scan/${encodeURIComponent(scan.id)}`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'The private scan could not start.');
    } finally { setBusy(false); }
  }

  function clearFile() { setFile(null); setError(''); if (input.current) input.current.value = ''; }

  return (
    <form id="resume-upload" className="resume-v5-upload" onSubmit={submit} aria-describedby="upload-disclosure">
      <div className="resume-v5-upload-title">
        <div><span className="resume-v5-icon" aria-hidden="true">⇧</span><h2>Upload your resume</h2></div>
        <span className="resume-v5-private">Private scan</span>
      </div>
      <label className={file ? 'resume-v5-drop is-ready' : 'resume-v5-drop'} htmlFor="resume-file">
        <span className="resume-v5-file-icon" aria-hidden="true">{file ? '✓' : '⇧'}</span>
        <strong>{file ? file.name : 'Choose a PDF or DOCX'}</strong>
        <span>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · Ready for analysis` : '10 MB maximum file size'}</span>
        <span className="btn btn-secondary">{file ? 'Choose another file' : 'Browse files'}</span>
      </label>
      <input ref={input} className="sr-only" id="resume-file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => {
        const next = event.target.files?.[0] ?? null;
        setFile(next); setError(next ? validateResumeFile(next) ?? '' : '');
      }} />
      {file && <button className="resume-v5-remove" type="button" onClick={clearFile}>Remove file</button>}
      <div className="resume-v5-requirements"><span>PDF or DOCX</span><span>Maximum 10 MB</span></div>
      <label className="resume-v5-field-label" htmlFor="job-description">Target Job Description <span>(Optional)</span></label>
      <textarea id="job-description" maxLength={20_000} rows={5} value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} placeholder="Paste the job description here to map your resume evidence against specific requirements..." />
      {error && <div className="resume-v5-alert is-error" role="alert"><strong>Scan not started</strong><span>{error}</span><button type="button" onClick={() => setError('')}>Dismiss</button></div>}
      {access && <p role="status">{scanCost(access)} {exhausted && <Link className="text-link" href="/workspace?tab=resume">View my scans and access</Link>}</p>}
      <button className="btn btn-primary resume-v5-submit" disabled={busy || exhausted || !file} type="submit">{busy ? 'Starting private scan…' : 'Start private scan'}</button>
      <div id="upload-disclosure" className="resume-v5-privacy"><span aria-hidden="true">◆</span><p><strong>Private workflow:</strong> Your files stay in private storage and are scheduled for deletion within 30 days. If you start AI tailoring, only selected resume passages and extracted requirement terms are sent to the official DeepSeek API; contact-like lines and raw files are excluded.</p></div>
      <p className="resume-v5-help">Need career context first? <Link href="/test">Take the free career test</Link>. It is optional for a basic scan.</p>
    </form>
  );
}
