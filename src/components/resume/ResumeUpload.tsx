'use client';

import Link from 'next/link';
import { scanCost, useScans } from './ScanAccess';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { resumeApi, validateResumeFile } from '@/lib/resume-api';
import { trackCareerEvent } from '@/lib/analytics';
import { ScanIcon as Icon } from './ScanIcon';

export function ResumeUpload({ targetId = '' }: { targetId?: string }) {
  const router = useRouter();
  const access = useScans();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [jobDescription, setJobDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [targetState, setTarget] = useState(targetId ? 'loading' : '');
  const edited = useRef(false);
  const pending = useRef(false);
  const attempt = useRef('');
  const unknown =
    access === null ||
    (!!access &&
      (typeof access.paid !== 'boolean' ||
        (access.paid ? !Number.isSafeInteger(access.remaining) : typeof access.free !== 'boolean')));
  const exhausted = !!access && (access.paid ? (access.remaining ?? 0) <= 0 : !access.free);
  const blocked = !access || access.review || exhausted || unknown;
  const latest = access?.scans[0];
  const returnVisit = !!(access?.v3 && exhausted && latest && !unknown && !access.review);
  useEffect(() => {
    if (!targetId) return;
    let active = true;
    fetch('/v1/job-feed/saved', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => (res.ok ? res.json() : { items: [] }))
      .then((data: { items?: { targetId?: string; description?: string }[] }) => {
        if (!active || edited.current) return;
        const text = data.items?.find((item) => item.targetId === targetId)?.description;
        if (!text || text.length > 50000) {
          setTarget('missing');
          return;
        }
        setJobDescription(text);
        setTarget('ready');
      })
      .catch(() => {
        if (active && !edited.current) setTarget('missing');
      });
    return () => {
      active = false;
    };
  }, [targetId]);

  function choose(files: FileList | null) {
    if (busy || blocked || !files?.length) return;
    const next = files[0];
    const reason = files.length !== 1 ? 'Choose one resume at a time.' : validateResumeFile(next);
    setFile(reason ? null : next);
    setError(reason || '');
    attempt.current = '';
    if (input.current) input.current.value = '';
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || busy || blocked || !file || targetState === 'loading') return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (!attempt.current)
        attempt.current =
          typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : 'resume-' + Date.now();
      trackCareerEvent('ats_scan_start', { source: 'ats_checker' });
      const scan = await resumeApi.createScan(file, jobDescription, attempt.current);
      trackCareerEvent('ats_scan_complete', { source: 'ats_checker' });
      router.push('/ats-resume-checker/scan/' + encodeURIComponent(scan.id));
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Scan interrupted. Check your scan history before retrying.',
      );
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <form
      id="resume-upload"
      className="entry-form"
      onSubmit={submit}
      data-clarity-mask="true"
      aria-label="ATS resume checker"
      aria-busy={busy}
    >
      {blocked ? (
        <div className="entry-access" data-loading={access === undefined} role="status">
          <strong>
            {access === undefined
              ? 'Checking your scan allowance…'
              : unknown
                ? 'We couldn’t verify your allowance.'
                : access?.review
                  ? 'Your credits need review.'
                  : access
                    ? scanCost(access)
                    : ''}
          </strong>
          {returnVisit && latest && <>
            <Link className="entry-latest recent-result" href={'/ats-resume-checker/scan/' + encodeURIComponent(latest.id)}>
              View my latest scan <Icon name="ArrowUpRight" />
            </Link>
            {latest.expires && <small>Available until {new Date(latest.expires).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</small>}
          </>}
          {unknown ? (
            <button type="button" onClick={() => window.location.reload()}>
              Try again
            </button>
          ) : access?.review ? (
            <Link href="/support">Contact support</Link>
          ) : exhausted ? (
            access?.v3 && !access.signedIn ?
            <Link prefetch={false} href="/v1/auth/google/start?return_to=%2Fats-resume-checker">{returnVisit ? 'Sign in to see your monthly free scans' : 'Sign in for up to 5 free scans a month'}</Link> :
            <Link href={access?.v3&&!access.paid?'/pricing':access?.member?'/workspace?tab=membership':'/workspace?tab=resume'}>{access?.v3&&!access.paid?'Compare options':access?.member?'Manage membership':'View my scans and access'}</Link>
          ) : null}
        </div>
      ) : (
        <>
          <div className="entry-inputs">
            <div className="entry-file">
              <h2>Upload your resume</h2>
              <input
                className="sr-only"
                type="file"
                aria-label="Choose a PDF or DOCX"
                id="resume-file"
                ref={input}
                disabled={busy}
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => choose(e.target.files)}
              />
              <div
                className={'entry-drop' + (drag ? ' dragging' : '') + (file ? ' chosen' : '')}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={(e) => {
                  if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
                    setDrag(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  choose(e.dataTransfer.files);
                }}
              >
                {file ? (
                  <>
                    <Icon name="DocumentText" />
                    <div>
                      <strong>{file.name}</strong>
                      <small>
                        {Math.max(1, Math.ceil(file.size / 1024)).toLocaleString('en-US')} KB ·{' '}
                        <label htmlFor="resume-file">Change file</label>
                      </small>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label="Remove file"
                      onClick={() => {
                        setFile(null);
                        setError('');
                        attempt.current = '';
                        input.current?.focus();
                      }}
                    >
                      <Icon name="XMark" />
                    </button>
                  </>
                ) : (
                  <label htmlFor="resume-file">
                    <svg className="entry-file-art" aria-hidden="true" viewBox="0 0 102 68" fill="none">
                      <ellipse cx="50" cy="61" rx="35" ry="4" fill="#c1d6bf" />
                      <g transform="rotate(-12 48 35)">
                        <rect
                          x="20"
                          y="10"
                          width="42"
                          height="50"
                          rx="5"
                          fill="#b0d5bd"
                          stroke="#417e65"
                          strokeWidth="1.7"
                        />
                      </g>
                      <g transform="rotate(7 53 35)">
                        <rect
                          x="33"
                          y="5"
                          width="43"
                          height="55"
                          rx="5"
                          fill="#fffefa"
                          stroke="#165c43"
                          strokeWidth="2"
                        />
                        <circle cx="44" cy="18" r="5" fill="#ef985d" />
                        <path
                          d="M54 16h14M54 21h9M41 31h27M41 38h27M41 45h18"
                          stroke="#458367"
                          strokeWidth="2.7"
                          strokeLinecap="round"
                        />
                      </g>
                      <circle cx="73" cy="49" r="11" fill="#006848" stroke="#f2f8ee" strokeWidth="2" />
                      <path
                        d="m68 49 3.5 3.5 6-7"
                        stroke="white"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M84 16l6-5m-3 11 7-1M18 7l3 5"
                        stroke="#f47b2c"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="entry-cta">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 16V3m-6 6 6-6 6 6M4 15v4q0 2 2 2h12q2 0 2-2v-4" />
                      </svg>
                      Choose resume
                    </span>
                    <small>
                      <span>or drop a file here · </span>PDF or DOCX, up to 10 MB
                    </small>
                  </label>
                )}
              </div>
              {file && (
                <button className="entry-cta" type="submit" disabled={busy || targetState === 'loading'}>
                  {busy ? 'Starting private scan…' : 'Start private scan'}
                  <Icon name="ArrowRight" />
                </button>
              )}
              {error && (
                <p className="entry-error" role="alert">
                  {error}
                </p>
              )}
            </div>
            <div className="entry-target">
              <label className="entry-job" htmlFor="job-description">
                Target job description <span>Optional</span>
              </label>
              <textarea
                id="job-description"
                disabled={busy}
                maxLength={50000}
                rows={6}
                value={jobDescription}
                placeholder="Paste the responsibilities and qualifications from a job posting to see how your experience compares."
                onChange={(e) => {
                  edited.current = true;
                  setTarget('');
                  attempt.current = '';
                  setJobDescription(e.target.value);
                }}
              />
              {targetState && (
                <small role="status">
                  {targetState === 'loading'
                    ? 'Loading saved job…'
                    : targetState === 'ready'
                      ? 'Added from your saved job.'
                      : 'Job unavailable. Paste the description or continue without one.'}
                </small>
              )}
            </div>
          </div>
          <p role="status" className="entry-cost">
            <Icon name="Check" />
            {access && scanCost(access)}
          </p>
        </>
      )}
      {latest && !returnVisit && (
        <Link className="entry-latest" href={'/ats-resume-checker/scan/' + encodeURIComponent(latest.id)}>
          View my latest scan {access?.v3 && latest.expires && '· Available until '+new Date(latest.expires).toLocaleDateString('en-US',{month:'short',day:'numeric'})} <Icon name="ArrowUpRight" />
        </Link>
      )}
      <a className="entry-example-link" href="#example">
        See a sample scan <Icon name="ArrowDown" />
      </a>
    </form>
  );
}
