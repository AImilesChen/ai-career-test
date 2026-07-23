'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { resumeApi, validateResumeFile } from '@/lib/resume-api';

function requestKey() { return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `resume-${Date.now()}`; }

export function ResumeUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [jobDescription, setJobDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) { setError('Choose a PDF or DOCX file before starting.'); return; }
    const validation = validateResumeFile(file);
    if (validation) { setError(validation); return; }
    setBusy(true); setError('');
    try {
      const scan = await resumeApi.createScan(file, jobDescription, requestKey());
      router.push(`/ats-resume-checker/scan/${encodeURIComponent(scan.id)}`);
    } catch (caught) {
      const message = caught instanceof ApiError ? caught.message : 'The private scan could not start.';
      setError(message);
    } finally { setBusy(false); }
  }

  return (
    <form id="resume-upload" className="resume-upload panel" onSubmit={submit} aria-describedby="upload-disclosure">
      <div className="resume-upload-heading">
        <div><p className="eyebrow">Private document review</p><h2>Upload for a private diagnostic</h2></div>
        <span className="usage-pill">1 anonymous scan total</span>
      </div>
      <label className="file-drop" htmlFor="resume-file">
        <strong>{file ? file.name : 'Choose a PDF or DOCX'}</strong>
        <span>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB selected` : 'Maximum 10 MB · PDF up to 10 pages'}</span>
        <span className="btn btn-secondary">Browse files</span>
      </label>
      <input ref={input} className="sr-only" id="resume-file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => {
        const next = event.target.files?.[0] ?? null;
        setFile(next); setError(next ? validateResumeFile(next) ?? '' : '');
      }} />
      {file && <button className="btn btn-quiet remove-file" type="button" onClick={() => { setFile(null); if (input.current) input.current.value = ''; }}>Remove file</button>}
      <label className="field-label" htmlFor="job-description">Target job description <span>(optional)</span></label>
      <textarea id="job-description" maxLength={20_000} rows={7} value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} placeholder="Paste a target job description to map wording and evidence. Without one, you will still receive general resume diagnostics." />
      {error && <div className="resume-alert resume-alert-error" role="alert"><strong>Scan not started</strong><span>{error}</span><button className="btn btn-secondary" type="button" onClick={() => setError('')}>Retry upload</button></div>}
      <button className="btn btn-primary resume-primary-action" disabled={busy || !file} type="submit">{busy ? 'Starting private scan…' : 'Start private scan'}</button>
      <p id="upload-disclosure" className="resume-disclosure">Your document is processed privately for this scan and scheduled for deletion within 30 days. Resume and job-description content is not sent to the AI model provider. This is a diagnostic aid—not an official employer ATS score or a promise of interviews or employment.</p>
      <p className="resume-help">Need career context first? <Link href="/test">Take the free career test</Link>. It is optional for a basic scan.</p>
    </form>
  );
}
