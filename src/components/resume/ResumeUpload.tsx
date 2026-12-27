'use client';

import Link from 'next/link';
import { useSessionState } from '../SessionProvider';
import { ResumePicker, JobToggle } from './ResumePicker';
import { ContinueScan, ScanMenu } from './ContinueScan';
import { scanCost, useScans } from './ScanAccess';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { resumeApi, RESUME_DOCX_MIME } from '@/lib/resume-api';
import { trackCareerEvent } from '@/lib/analytics';
import { ScanIcon as Icon } from './ScanIcon';

export function ResumeUpload({ targetId = '' }: { targetId?: string }) {
  const router = useRouter();
  // Auth creates the guest cookie. Do not check allowance or submit ahead of it.
  const { status } = useSessionState();
  const data = useScans(status === 'ready');
  const [removed, setRemoved] = useState<string[]>([]);
  const onDelete = (id: string) => setRemoved((ids) => [...ids, id]);
  const allowance = data && { ...data, scans: data.scans.filter((scan) => !removed.includes(scan.id)) };
  const access = status === 'failed' ? null : status === 'ready' ? allowance : undefined;
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(!!targetId);
  const [file, setFile] = useState<File | null>(null);
  const [jobDescription, setJobDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [targetState, setTarget] = useState(targetId ? 'loading' : '');
  const edited = useRef(false);
  const pending = useRef(false);
  const attempt = useRef('');
  // Scan history is optional. The session itself is required to own an upload.
  const unlimited = process.env.NEXT_PUBLIC_PRO_PREVIEW === '1' || access?.unlimited;
  const unknown =
    access === null ||
    (!!access &&
      (typeof access.paid !== 'boolean' ||
        (access.paid ? !Number.isSafeInteger(access.remaining) : typeof access.free !== 'boolean')));
  const exhausted = !!access && (access.paid ? (access.remaining ?? 0) <= 0 : !access.free);
  const blocked = status !== 'ready' || (!unlimited && (!access || access.review || exhausted || unknown));
  const latest = access?.scans[0];
  const returnVisit = !!(!unlimited && access?.v3 && exhausted && latest && !unknown && !access.review);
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

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (
      pending.current ||
      busy ||
      blocked ||
      (paste ? !text.trim() || text.length > 40000 : !file) ||
      targetState === 'loading'
    )
      return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (!attempt.current)
        attempt.current =
          typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : 'resume-' + Date.now();
      trackCareerEvent('ats_scan_start', { source: 'ats_checker' });
      let source = file;
      if (paste) {
        const { buildDocx } = await import('@/lib/resume-docx');
        const content = text
          .replace(/\r\n?/g, '\n')
          .replace(/[^\t\n\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
          .trim();
        if (!content) {
          setError('Enter readable resume text.');
          pending.current = false;
          setBusy(false);
          return;
        }
        source = new File([new Uint8Array(buildDocx(content))], 'Pasted resume.docx', {
          type: RESUME_DOCX_MIME,
        });
      }
      if (!source) throw new Error('Missing resume');
      const scan = await resumeApi.createScan(source, jobDescription, attempt.current);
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

  const cost = unlimited ? 'Unlimited free scans & rechecks' :
    access?.v3 && !access.paid && !access.signedIn
      ? '1 free guest scan'
      : access?.v3 && access.signedIn && (!access.paid || access.member)
        ? `${access.member ? 'Career Pro · ' : ''}${access.remaining} ${access.paid ? '' : 'free '}scan${access.remaining === 1 ? '' : 's'} left`
        : access && scanCost(access);
  function switchMode(next: boolean) {
    setPaste(next);
    setError('');
    attempt.current = '';
    requestAnimationFrame(() => document.getElementById(next ? 'ats-text' : 'ats-choose')?.focus());
  }
  return (
    <div id="resume-upload" data-clarity-mask="true">
      {removed.length > 0 && (
        <p role="status" className="ats-note">
          Scan removed.
        </p>
      )}
      {returnVisit && access ? (
        <ContinueScan key={latest?.id} access={access} onDelete={onDelete} />
      ) : (
        <>
          <form className="ats-panel" aria-label="ATS resume checker" aria-busy={busy} onSubmit={submit}>
            {blocked ? (
              <div className="ats-limit" data-loading={access === undefined} role="status">
                <strong>
                  {access === undefined
                    ? 'Preparing your upload…'
                    : unknown
                      ? 'We couldn’t start your session.'
                      : access?.review
                        ? 'Your credits need review.'
                        : access
                          ? access.v3 && !access.signedIn && !access.paid
                            ? 'Sign in for 5 free scans a month, including your guest scan.'
                            : scanCost(access)
                          : ''}
                </strong>
                {unknown ? (
                  <button type="button" onClick={() => window.location.reload()}>
                    Try again
                  </button>
                ) : access?.review ? (
                  <Link href="/support">Contact support</Link>
                ) : exhausted ? (
                  access?.v3 && !access.signedIn ? (
                    <Link
                      className="entry-cta"
                      prefetch={false}
                      href="/v1/auth/google/start?return_to=%2Fats-resume-checker"
                    >
                      Sign in for a new scan
                    </Link>
                  ) : (
                    <Link
                      className="entry-cta"
                      href={
                        access?.v3 && !access.paid
                          ? '/pricing'
                          : access?.member
                            ? '/workspace?tab=membership'
                            : '/workspace?tab=resume'
                      }
                    >
                      {access?.v3 && !access.paid
                        ? 'Explore Career Pro'
                        : access?.member
                          ? 'Manage membership'
                          : 'View my scans and access'}
                    </Link>
                  )
                ) : null}
              </div>
            ) : (
              <>
                {paste ? (
                  <div className="ats-text">
                    <div className="ats-pair">
                      <label htmlFor="ats-text">Resume text</label>
                      <button
                        className="ats-link"
                        type="button"
                        disabled={busy}
                        onClick={() => switchMode(false)}
                      >
                        Use a file
                      </button>
                    </div>
                    <textarea
                      id="ats-text"
                      rows={7}
                      value={text}
                      disabled={busy}
                      placeholder="Paste your resume here…"
                      aria-describedby="text-hint"
                      onChange={(e) => {
                        setText(e.target.value);
                        setError('');
                        attempt.current = '';
                      }}
                    />
                    <div className="ats-pair">
                      <small id="text-hint">
                        We check your text as a private DOCX. Original layout isn’t included.
                      </small>
                      <button
                        className="ats-link"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setText('');
                          setError('');
                          attempt.current = '';
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                ) : (
                  <ResumePicker
                    file={file}
                    disabled={busy}
                    onPaste={() => switchMode(true)}
                    onChange={(file, error) => {
                      setFile(file);
                      setError(error);
                      attempt.current = '';
                    }}
                  />
                )}
                <JobToggle
                  open={open}
                  toggle={() => setOpen(!open)}
                  filled={!!jobDescription.trim()}
                  disabled={busy}
                />
                <div id="target-field" hidden={!open}>
                  <textarea
                    aria-label="Target job description"
                    id="job-description"
                    disabled={busy}
                    maxLength={50000}
                    rows={5}
                    value={jobDescription}
                    placeholder="Paste the responsibilities and qualifications from the job posting…"
                    onChange={(e) => {
                      edited.current = true;
                      setTarget('');
                      attempt.current = '';
                      setJobDescription(e.target.value);
                    }}
                  />
                  <div className="ats-pair">
                    <small role="status">
                      {targetState === 'loading'
                        ? 'Loading saved job…'
                        : targetState === 'ready'
                          ? 'Added from your saved job.'
                          : targetState === 'missing'
                            ? 'Job unavailable. Paste a description or continue without one.'
                            : ''}
                    </small>
                    {jobDescription && (
                      <button
                        type="button"
                        disabled={busy}
                        className="ats-link"
                        onClick={() => {
                          edited.current = true;
                          setTarget('');
                          attempt.current = '';
                          setJobDescription('');
                        }}
                      >
                        Clear job
                      </button>
                    )}
                  </div>
                </div>
                {error && (
                  <p className="entry-error" role="alert">
                    {error}
                  </p>
                )}
                {paste && text.length > 40000 && (
                  <p role="alert" className="entry-error">
                    Shorten your resume to 40,000 characters or upload a file.
                  </p>
                )}
                {(paste || file) && (
                  <div className="ats-submit">
                    <button
                      className="entry-cta"
                      type="submit"
                      disabled={
                        busy || targetState === 'loading' || (paste && (!text.trim() || text.length > 40000))
                      }
                    >
                      {busy ? 'Checking…' : access?.paid && !unlimited ? 'Check my resume' : 'Check my resume for free'}
                      <Icon name="ArrowRight" />
                    </button>
                  </div>
                )}
              </>
            )}
          </form>
          <div className="ats-foot">
            {!blocked && (
              <span role="status">
                <Icon name="Check" />
                {cost}
              </span>
            )}
            {latest && access?.v3 ? (
              <ScanMenu disabled={busy} access={access} onDelete={onDelete} />
            ) : latest ? (
              <Link href={'/ats-resume-checker/scan/' + encodeURIComponent(latest.id)}>
                View my latest scan
              </Link>
            ) : (
              <Link href="/ats-resume-checker/sample">
                See sample scan <Icon name="ArrowUpRight" />
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}
