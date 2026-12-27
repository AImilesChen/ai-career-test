'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import type { ResumeScan, EvidenceItem } from '@/lib/resume-api';
import { ScanIcon as Icon } from './ScanIcon';
import { scanPath, type ScanAccess } from './ScanAccess';
import { ScanActions } from './ScanActions';
import { Membership } from './Membership';
import { Source } from './ScanSource';
import { Overview, Breakdown, CompareLines } from './ReportBlocks';
import { WritingReview, RecheckSummary, useReview, QuoteControl } from './ReviewDetails';
import { display, jobAdvice } from './review-advice';
import './resume-result.css';

type Panel = 'menu' | 'resume' | 'job' | 'compare' | 'revision' | 'pro' | EvidenceItem;
function highlight(text?: string, term?: string) {
  if (!text || !term) return text;
  const start = text.toLowerCase().indexOf(term.toLowerCase());
  return start < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, start + term.length)}</mark>
      {text.slice(start + term.length)}
    </>
  );
}

function JobMatch({
  rows,
  open,
  review,
}: {
  rows: EvidenceItem[];
  open: (item: EvidenceItem) => void;
  review: ReturnType<typeof useReview>;
}) {
  const rank = (r: EvidenceItem) =>
    (r.importance === 'preferred' ? 10 : r.importance === 'required' ? 0 : 5) +
    (r.kind === 'skill' ? 0 : 2) +
    (r.state === 'ambiguous' ? 0 : 1);
  const supported = rows.filter((r) => r.state === 'supported' && r.kind === 'skill');
  const gaps = rows.filter((r) => !supported.includes(r)).sort((a, b) => rank(a) - rank(b));
  const primary = gaps.filter((r) => r.kind === 'skill' && r.importance !== 'preferred');
  const rest = gaps.filter((r) => !primary.includes(r));
  const excerpt = (row: EvidenceItem) => review.data?.evidence.find((e) => e.id === row.jdRequirementId);
  function detail(row: EvidenceItem) {
    const name = display(row),
      item = excerpt(row);
    const [advice, question] = jobAdvice(row, name);
    const prompt =
      question && item?.need && /\bdata (?:cleaning|cleansing)\b/i.test(item.need) && name === 'Python'
        ? 'If you cleaned data with Python, which dataset did you use and what did you correct? For example, did you remove duplicate records or fix inconsistent dates?'
        : question;
    const status =
      row.state === 'supported'
        ? 'Supported'
        : row.state === 'missing_evidence'
          ? 'Not found'
          : row.state === 'missing_wording'
            ? 'Check wording'
            : row.kind === 'skill'
              ? 'Needs detail'
              : 'Confirm';
    return (
      <article className="rvItem" key={row.id}>
        <div className="rvRow">
          <span className="rvStatus">
            {row.importance === 'preferred'
              ? 'Preferred'
              : row.importance === 'required'
                ? 'Required'
                : 'Job posting'}{' '}
            · {status}
          </span>
          {!!row.resumeSpanIds?.length && (
            <button className="link" onClick={() => open(row)}>
              View source <Icon name="DocumentText" />
            </button>
          )}
        </div>
        <h3>
          {question ? 'Show how you used ' : ''}
          {name}
        </h3>
        {(item?.need || item?.quote) && (
          <CompareLines
            left="Job requirement"
            right="Your resume"
            before={highlight(
              item.need,
              name === 'Python' && /data cleaning/i.test(item.need || '') ? 'data cleaning' : name,
            )}
            after={highlight(item.quote, name)}
          />
        )}
        {!prompt && row.state !== 'missing_evidence' && <p>{row.rationale}</p>}
        <p className="rvHint">
          <Icon name="LightBulb" />
          {prompt || advice}
        </p>
      </article>
    );
  }
  return (
    <>
      <section className="rvSection" id="resume-evidence-map">
        <div className="rvRow">
          <h2>How you match this job</h2>
          <QuoteControl review={review} />
        </div>
        {review.data === null && (
          <p role="alert">Source excerpts are unavailable. Saved checks are still visible.</p>
        )}
        <div className="rvPaper">
          {primary.map(detail)}
          {!!supported.length && (
            <div className="rvItem">
              <h3>
                {supported.length} {supported.length === 1 ? 'skill' : 'skills'} backed by experience
              </h3>
              <div className="rvSkills">
                {supported.map((row) => (
                  <div key={row.id}>
                    <b>
                      <Icon name="Check" /> {display(row)}
                    </b>
                    <p>{excerpt(row)?.quote || row.rationale}</p>
                    {!!row.resumeSpanIds?.length && (
                      <button className="link" onClick={() => open(row)}>
                        View source
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {!primary.length && !supported.length && (
            <p className="rvItem">
              No individual skills identified. Check the full posting against your experience.
            </p>
          )}
        </div>
      </section>
      {!!rest.length && (
        <section className="rvSection">
          <h2>Other requirements to check</h2>
          <div className="rvPaper">{rest.map(detail)}</div>
        </section>
      )}
    </>
  );
}

function Offer({ open, targeted }: { open: () => void; targeted: boolean }) {
  return (
    <section className="rvSection rvPro">
      <div className="rvLabel">Career Pro · $19.99/month</div>
      <h2>{targeted ? 'Tailor your resume to this job' : 'Want help rewriting your resume?'}</h2>
      <div className="rvRow">
        <p>{targeted
          ? 'Get AI rewrites based on your experience and the job requirements. Review each change before exporting.'
          : 'Add a job description to get AI rewrites for that role. Choose which edits to keep.'}</p>
        <button className="primary" onClick={open}>
          Explore AI tailoring <Icon name="ArrowRight" />
        </button>
      </div>
    </section>
  );
}

function summary(scan: ResumeScan, required: EvidenceItem[], count: number) {
  const q = scan.quality;
  if (scan.recheck?.child) {
    const diff = scan.revision;
    return [
      diff?.added === 1 && diff.removed === 1 ? 'One line replaced' : 'Your revised resume',
      'Compare the saved checks below, then review the suggestions for this version.',
    ];
  }
  if (required.length) {
    const gap = required.find((r) => r.state !== 'supported');
    return [
      gap
        ? gap.rationale.startsWith('Mentioned,')
          ? display(gap) + ' needs a work example'
          : 'Check ' + display(gap)
        : 'All required skills have support',
      count +
        ' of ' +
        required.length +
        (required.length === 1
          ? count
            ? ' required skill has a work example. '
            : ' required skills have a work example. '
          : ' required skills have a work example. ') +
        (gap
          ? gap.rationale.startsWith('Mentioned,')
            ? 'Explain where you used ' + display(gap) + ' if you have a real example.'
            : gap.rationale
          : 'Confirm that each example reflects your own contribution.'),
    ];
  }
  if (scan.issues?.length) return [scan.issues[0].title, scan.issues[0].detail];
  if (q && q.unique > q.purpose)
    return [
      q.unique - q.purpose === 1 && scan.checks?.every((c) => c.key === 'context' || c.points === c.max)
        ? 'Strong structure, one detail missing'
        : 'Clarify the purpose of your work',
      q.purpose +
        ' of ' +
        q.unique +
        ' distinct statements describe a purpose or outcome. Show who used the work or what changed.',
    ];
  if (q?.listedOnly.length)
    return [
      'Give your skills more context',
      'Look for a project or work example for ' + q.listedOnly.slice(0, 3).join(', ') + '.',
    ];
  return [
    'Review your work examples',
    'Check which details came through clearly and where you could make a contribution easier to understand.',
  ];
}
export function ResumeResult({
  scan,
  access,
  actions,
  management,
}: {
  scan: ResumeScan;
  access: ScanAccess;
  actions: ReactNode;
  management: ReactNode;
}) {
  const review = useReview(scan.id);
  const [panel, open] = useState<Panel>();
  const dialog = useRef<HTMLDialogElement>(null);
  const current = access.scans.find((s) => s.id === scan.id);
  const original = access.scans.find((s) => s.id === current?.originalId && !s.child);
  const child = !!scan.recheck?.child;
  const job = scan.jobDescriptionStatus === 'AVAILABLE';
  const compare = !child && !job && scan.status === 'no_jd_result';
  const canRecheck = !child && !!(scan.recheck?.unlimited || scan.recheck?.left);
  const rows = scan.evidence || [];
  const required = rows.filter((r) => r.kind === 'skill' && r.importance === 'required');
  const count = required.filter((r) => r.state === 'supported').length;
  const score = scan.diagnosticScore;
  const path = scanPath(scan.id);
  const paid = access.paid && !access.review;
  const [headline, description] = summary(scan, required, count);
  const gapView = job && !child && required.length > 0;
  const showOffer = !access.review && !paid && !access.member;
  useEffect(() => {
    const jump = () => {
      const id = location.hash.slice(1);
      if (id === 'revision' && canRecheck) open('revision');
      if (id === 'sample') document.getElementById('breakdown')?.scrollIntoView?.();
      if (id === 'compare-job' && compare) open('compare');
      if (
        ['compare-job', 'changes', 'writing-guide', 'resume-evidence-map'].includes(id) &&
        !location.search.includes('compared=1')
      )
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView?.());
    };
    jump();
    window.addEventListener('hashchange', jump);
    return () => window.removeEventListener('hashchange', jump);
  }, [canRecheck, compare]);
  useEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal();
  }, [panel]);
  const links = (
    <>
      <Link href="/ats-resume-checker">Resume checker</Link>
      <Link href="/workspace?tab=resume">My scans</Link>
      <Link href={access.member ? '/workspace?tab=membership' : '/pricing#career-pro'}>Career Pro</Link>
    </>
  );
  return (
    <main id="main" className="resumeP2 rvPage" data-clarity-mask="true">
      <header className="top">
        <div>
          <Link className="logo" href="/">
            <Image unoptimized src="/home/mark.webp" width={37} height={32} alt="" />
            AI Career Test
          </Link>
          <nav>{links}</nav>
          <div className="acct">
            {access.signedIn ? (
              <Link href="/workspace?tab=resume">Workspace</Link>
            ) : (
              <a className="quiet" href={'/v1/auth/google/start?return_to=' + encodeURIComponent(path)}>
                Sign in <Icon name="ArrowUpRight" />
              </a>
            )}
            <button className="hamb" aria-label="Open menu" onClick={() => open('menu')}>
              <Icon name="Bars3" />
            </button>
          </div>
        </div>
      </header>
      <div className="wrap result">
        <div className="titlebar">
          <div>
            <h1>
              {child ? 'What' : job ? scan.jobTitle || 'Job' : 'Your resume'}{' '}
              <span className="stroke">
                {child ? 'changed' : job ? 'match' : 'review'}
                <svg aria-hidden="true" viewBox="0 0 200 15" preserveAspectRatio="none">
                  <path d="M3 9Q87 -6 196 8 Q203 12 195 13 Q94 5 5 14 Q-2 14 3 9" fill="#f47b2c" />
                </svg>
              </span>
            </h1>
            <div className="meta">
              {(scan.fileName || current?.fileName) && <span>{scan.fileName || current?.fileName}</span>}
              <button onClick={() => open('resume')}>
                <Icon name="DocumentText" />
                View resume
              </button>
              {job && (
                <button onClick={() => open('job')}>
                  Job description
                  <Icon name="ArrowUpRight" />
                </button>
              )}
            </div>
          </div>
          <Image className="finder" unoptimized width={282} height={148} src="/home/finder.webp" alt="" />
        </div>
        <Overview
          value={gapView ? count : score}
          total={gapView ? required.length : 100}
          label={gapView ? 'Required skills' : 'Structure score'}
          title={headline}
          description={description}
        >
          {canRecheck ? (
            <button className="primary" onClick={() => open('revision')}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  d="M21 4v6h-6M3 20v-6h6M21 10a9 9 0 0 0-16-4M3 14a9 9 0 0 0 16 4"
                />
              </svg>
              Recheck for free
            </button>
          ) : child && original ? (
            <Link className="primary" href={scanPath(original.id)}>
              View original <Icon name="ArrowUpRight" />
            </Link>
          ) : (
            !child && <span>No rechecks left</span>
          )}
          <a href="#breakdown" className="link">
            {gapView && typeof score === 'number' ? 'Structure · ' + score + '/100' : 'Score breakdown'}{' '}
            <Icon name="ArrowDown" />
          </a>
        </Overview>
        {child && <RecheckSummary scan={scan} parentId={original?.id} review={review} />}
        {job && <JobMatch rows={rows} open={open} review={review} />}
        <WritingReview scan={scan} review={review} />
        <Breakdown scan={scan} />
        {(compare || (child && original?.canCompare)) && (
          <div className="rvCall rvRow" id="compare-job">
            <div>
              <h3>Have a job in mind?</h3>
              <p>See which requirements your experience supports.</p>
            </div>
            {compare ? (
              <button className="primary" onClick={() => open('compare')}>
                Compare with a job <Icon name="ArrowRight" />
              </button>
            ) : (
              original && (
                <Link className="primary" href={scanPath(original.id) + '#compare-job'}>
                  Compare original with a job
                </Link>
              )
            )}
          </div>
        )}
        {child && (original?.canRecheck || !!original?.rechecks) && (
          <Link className="link" href={scanPath(original.id) + '#revision'}>
            Recheck another revision
          </Link>
        )}
        {access.review ? (
          <p className="rvSection">
            Free scans are available. Your paid credits need review.{' '}
            <Link className="link" href="/support">
              Contact support
            </Link>
          </p>
        ) : paid ? (
          compare && access.member && !current?.version ? null : (
            <div className="rvSection box paidTools">
              {(!compare || !access.member) && actions}
              {current?.version && (
                <Link className="link" href={path + '/versions/' + encodeURIComponent(current.version)}>
                  Latest version
                </Link>
              )}
            </div>
          )
        ) : showOffer ? (
          <Offer targeted={job} open={() => open('pro')} />
        ) : null}
        <details className="manageResult">
          <summary>
            Manage or delete scan <Icon name="ChevronDown" />
          </summary>
          {management}
        </details>
        <footer>
          <span className="rvPrivate">
            <Icon name="LockClosed" />
            Private scan
          </span>
          <Link href="/workspace?tab=resume">My scans</Link>
          <Link href="/ats-resume-checker">
            {access.unlimited || access.remaining ? 'New scan' : 'Resume checker'} <Icon name="ArrowRight" />
          </Link>
        </footer>
      </div>
      <dialog
        ref={dialog}
        aria-label={
          panel === 'revision'
            ? 'Recheck resume'
            : panel === 'pro'
              ? 'Career Pro'
              : panel === 'compare'
                ? 'Compare with a job'
                : panel === 'menu'
                  ? 'Review menu'
                  : 'Source text'
        }
        onClose={() => open(undefined)}
      >
        <button className="x" aria-label="Close" onClick={() => dialog.current?.close()}>
          <Icon name="XMark" />
        </button>
        {panel === 'menu' && <div className="menuLinks">{links}</div>}
        {panel === 'compare' && compare && (
          <ScanActions compare left={0} attached={false} originalId={scan.id} />
        )}
        {panel === 'revision' && (
          <ScanActions originalId={scan.id} left={Number(canRecheck)} attached={job} compare={false} />
        )}
        {panel === 'pro' && showOffer && <Membership scan={scan.id} review />}
        {(panel === 'job' || panel === 'resume' || typeof panel === 'object') && (
          <Source
            id={scan.id}
            part={panel === 'job' ? 'job' : 'resume'}
            item={typeof panel === 'object' ? panel : undefined}
          />
        )}
      </dialog>
    </main>
  );
}
