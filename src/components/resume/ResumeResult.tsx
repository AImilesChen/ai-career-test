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
import { ScoreDetails } from './FreeReview';
import { WritingReview, RecheckSummary } from './ReviewDetails';
import { display, jobAdvice } from './review-advice';
import './resume-result.css';

type Panel = 'menu' | 'resume' | 'job' | 'score' | 'revision' | 'pro' | EvidenceItem;
function Pattern({ text }: { text: string }) {
  return (
    <div className="pattern">
      <b>Try this</b>
      {text.split(/(\[[^\]]+\])/).map((part, i) => (part.startsWith('[') ? <em key={i}>{part}</em> : part))}
    </div>
  );
}
function JobMatch({ rows, open }: { rows: EvidenceItem[]; open: (item: EvidenceItem) => void }) {
  const rank = (r: EvidenceItem) =>
    (r.importance === 'preferred' ? 4 : r.importance === 'required' ? 0 : 2) +
    (r.kind === 'skill' ? 0 : 0.5) +
    (r.state === 'ambiguous' ? 0 : 1);
  const [first, ...rest] = rows.filter((r) => r.state !== 'supported').sort((a, b) => rank(a) - rank(b));
  const supported = rows.filter((r) => r.state === 'supported');
  function detail(r: EvidenceItem) {
    const [next, pattern] = jobAdvice(r, display(r));
    const status =
      r.state === 'supported'
        ? 'Supported'
        : r.state === 'missing_wording'
          ? 'Wording'
          : r.state === 'missing_evidence'
            ? 'Not found'
            : r.kind === 'skill'
              ? 'Needs detail'
              : 'Verify';
    return (
      <details className="evidence" key={r.id}>
        <summary>
          {display(r)}
          <span className={'tag ' + (r.state === 'supported' ? '' : 'warn')}>{status}</span>
          <Icon name="ChevronDown" />
        </summary>
        <div>
          <p>
            <b>
              {r.importance === 'preferred'
                ? 'Preferred · '
                : r.importance === 'required'
                  ? 'Required · '
                  : ''}
            </b>
            {r.rationale}
          </p>
          <p>{next}</p>
          {pattern && <Pattern text={pattern} />}
          {!!r.resumeSpanIds?.length && (
            <button className="link" onClick={() => open(r)}>
              View source <Icon name="DocumentText" />
            </button>
          )}
        </div>
      </details>
    );
  }
  const name = first && display(first);
  const [next, pattern] = first ? jobAdvice(first, name) : [];
  return (
    <div id="resume-evidence-map">
      <div className="mainFix">
        {first ? (
          <>
            <h2>
              {pattern ? 'Show how you used ' : first.importance === 'preferred' ? 'Optional · ' : 'Check '}
              {name}
            </h2>
            <p>
              {pattern && first.rationale.startsWith('Mentioned,') ? (
                name + ' is listed without an example. If you used it, add one under Experience or Projects.'
              ) : (
                <>
                  {!pattern && first.rationale + ' '}
                  {next}
                </>
              )}
            </p>
            {pattern && <Pattern text={pattern} />}
          </>
        ) : (
          <>
            <h2>
              {supported.length
                ? 'Your examples cover the detected requirements'
                : 'No clear requirements found'}
            </h2>
            <p>
              {supported.length
                ? 'Check that each example reflects your own work.'
                : 'Check the job description against your resume manually. You can still review your writing.'}
            </p>
          </>
        )}
      </div>
      {!!first?.resumeSpanIds?.length && (
        <button className="sourceRow" onClick={() => open(first)}>
          See the original line <Icon name="ArrowUpRight" />
        </button>
      )}
      {rest.map(detail)}
      {!!supported.length && (
        <details>
          <summary>
            <Icon name="Check" />
            {supported.length} supported {supported.length === 1 ? 'requirement' : 'requirements'}
            <Icon name="ChevronDown" />
          </summary>
          {supported.map(detail)}
        </details>
      )}
    </div>
  );
}

const samples = [
  ['Reduced reporting time by 25% using SQL.', 'Used SQL to cut reporting time by 25%.'],
  [
    'Built Power BI dashboards for weekly inventory reviews.',
    'Built weekly inventory review dashboards in Power BI.',
  ],
  ['Created Excel forecasts for seasonal demand.', 'Forecasted seasonal demand in Excel.'],
];
function Offer({ open }: { open: () => void }) {
  const [i, select] = useState(0);
  return (
    <section className="box promote">
      <h3>
        <Icon name="Pencil" /> Career Pro
      </h3>
      <p>Tailor your resume to this job, review each edit and export a new copy.</p>
      <details>
        <summary>
          See a sample edit <Icon name="ChevronDown" />
        </summary>
        <div className="sample" aria-live="polite">
          <small>Original</small>
          <p>{samples[i][0]}</p>
          <div>
            <small>Sample edit</small>
            <p>{samples[i][1]}</p>
          </div>
        </div>
        <button className="link" onClick={() => select((i + 1) % samples.length)}>
          Next example <Icon name="ArrowRight" />
        </button>
      </details>
      <button className="outline wide" onClick={open}>
        View Pro · $19.99/month <Icon name="ArrowRight" />
      </button>
    </section>
  );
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
  const [panel, open] = useState<Panel>();
  const [writing, select] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = access.scans.find((s) => s.id === scan.id);
  const original = access.scans.find((s) => s.id === current?.originalId && !s.child);
  const child = !!scan.recheck?.child;
  const job = scan.jobDescriptionStatus === 'AVAILABLE';
  const compare = !child && !job && scan.status === 'no_jd_result';
  const left = child ? 0 : scan.recheck?.left || 0;
  const rows = scan.evidence || [];
  const required = rows.filter((r) => r.kind === 'skill' && r.importance === 'required');
  const count = required.filter((r) => r.state === 'supported').length;
  const score = scan.diagnosticScore;
  const path = scanPath(scan.id);
  const paid = access.paid && !access.review;
  useEffect(() => {
    const jump = () => {
      const id = location.hash.slice(1);
      if (id === 'revision' && left) open('revision');
      if (id === 'sample') open('score');
      if (id === 'writing-guide' || id === 'resume-evidence-map') select(id === 'writing-guide');
      if (
        ['compare-job', 'changes', 'writing-guide', 'resume-evidence-map'].includes(id) &&
        !location.search.includes('compared=1')
      )
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView?.());
    };
    jump();
    window.addEventListener('hashchange', jump);
    return () => window.removeEventListener('hashchange', jump);
  }, [left]);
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
  const scoreButton = (
    <button className="link" onClick={() => open('score')}>
      Score details <Icon name="InformationCircle" />
    </button>
  );
  return (
    <main id="main" className="resumeP2" data-clarity-mask="true">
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
              {child ? 'What ' : 'Your resume '}
              <span className="stroke">
                {child ? 'changed' : 'review'}
                <svg aria-hidden="true" viewBox="0 0 200 15" preserveAspectRatio="none">
                  <path d="M3 9Q87 -6 196 8 Q203 12 195 13 Q94 5 5 14 Q-2 14 3 9" fill="#f47b2c" />
                </svg>
              </span>
            </h1>
            <div className="meta">
              {child && original && (
                <Link href={scanPath(original.id)}>
                  View original <Icon name="ArrowUpRight" />
                </Link>
              )}
              <button onClick={() => open('resume')}>
                <Icon name="DocumentText" />
                View resume
              </button>
              {job && (
                <button onClick={() => open('job')}>
                  {scan.jobTitle || 'Job description'}
                  <Icon name="ArrowUpRight" />
                </button>
              )}
              {child && scoreButton}
            </div>
          </div>
          <Image className="finder" unoptimized width={282} height={148} src="/home/finder.webp" alt="" />
        </div>
        {child ? (
          <div className="box changeBox" id="changes">
            <RecheckSummary scan={scan} parentId={original?.id} />
            {original?.canCompare && (
              <Link className="link" href={scanPath(original.id) + '#compare-job'}>
                Compare original with a job
              </Link>
            )}
            {!!original?.rechecks && (
              <Link className="link" href={scanPath(original.id) + '#revision'}>
                Recheck another revision
              </Link>
            )}
          </div>
        ) : (
          <section className={'box overview' + (required.length ? '' : ' nojob')}>
            <div className="stat">
              {typeof score === 'number' && (
                <div
                  className="meter"
                  style={{
                    background:
                      'conic-gradient(var(--g) ' + Math.max(0, Math.min(100, score)) + '%,#dfebdc 0)',
                  }}
                >
                  <b>{score}</b>
                  <small>/100</small>
                </div>
              )}
              <div>
                <h3>Structure</h3>
                {scoreButton}
              </div>
            </div>
            {!!required.length && (
              <div className="mid">
                <h3>
                  <strong>
                    {count} of {required.length}
                  </strong>{' '}
                  required {required.length === 1 ? 'skill' : 'skills'}
                </h3>
                <div className="segments" aria-hidden="true">
                  {required.map((r, i) => (
                    <i key={r.id} style={{ background: i < count ? '#488965' : '#e3e9df' }} />
                  ))}
                </div>
              </div>
            )}
            <div className="fast">
              {left > 0 ? (
                <button className="primary" onClick={() => open('revision')}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M21 4v6h-6M3 20v-6h6M21 10a9 9 0 0 0-16-4M3 14a9 9 0 0 0 16 4" />
                  </svg>
                  Recheck for free
                </button>
              ) : (
                <span>No rechecks left</span>
              )}
              {compare && (
                <a className="link" href="#compare-job">
                  Compare with a job <Icon name="ArrowDown" />
                </a>
              )}
            </div>
          </section>
        )}
        <div className="columns">
          <section className="box report">
            {job && (
              <div className="tabs">
                <button
                  className={writing ? '' : 'sel'}
                  aria-pressed={!writing}
                  onClick={() => select(false)}
                >
                  Job match
                </button>
                <button className={writing ? 'sel' : ''} aria-pressed={writing} onClick={() => select(true)}>
                  Writing tips
                </button>
              </div>
            )}
            <div className="body">
              {job && (
                <div hidden={writing}>
                  <JobMatch rows={rows} open={open} />
                </div>
              )}
              <div hidden={job && !writing}>
                <WritingReview scan={scan} />
              </div>
            </div>
          </section>
          <aside>
            {compare && (
              <div className="box addjob">
                <ScanActions compare left={0} attached={false} originalId={scan.id} />
              </div>
            )}
            {access.review ? (
              <p>
                Credits need review. <Link href="/support">Contact support</Link>
              </p>
            ) : paid ? (
              compare && access.member && !current?.version ? null : (
                <div className="box paidTools">
                  {(!compare || !access.member) && actions}
                  {current?.version && (
                    <Link className="link" href={path + '/versions/' + encodeURIComponent(current.version)}>
                      Latest version
                    </Link>
                  )}
                </div>
              )
            ) : job ? (
              <Offer open={() => open('pro')} />
            ) : null}
          </aside>
        </div>
        <details className="manageResult">
          <summary>
            Manage scan <Icon name="ChevronDown" />
          </summary>
          {management}
        </details>
        <footer>
          <Link href="/workspace?tab=resume">My scans</Link>
          <Link href="/ats-resume-checker">
            {access.remaining ? 'New scan' : 'Resume checker'} <Icon name="ArrowRight" />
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
              : panel === 'score'
                ? 'Score details'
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
        {panel === 'score' && <ScoreDetails scan={scan} />}
        {panel === 'revision' && (
          <ScanActions originalId={scan.id} left={left} attached={job} compare={false} />
        )}
        {panel === 'pro' && job && !access.review && !paid && <Membership scan={scan.id} review />}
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
