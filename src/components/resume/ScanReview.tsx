'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { resumeApi, type EvidenceItem, type ResumeScan } from '@/lib/resume-api';
import { useSessionState } from '../SessionProvider';
import { ScanIcon as Icon } from './ScanIcon';
import { FreeReview } from './FreeReview';
import { ScanPurchase } from './ScanPurchase';
import type { ScanAccess } from './ScanAccess';
import './scan-review.css';

type View = 'menu' | 'score' | 'pack' | 'job' | 'resume' | 'excerpt';
const terms: Record<string, string> = {
  sql: 'SQL',
  'power bi': 'Power BI',
  'amazon web services': 'Amazon Web Services',
  'sql server': 'SQL Server',
  postgresql: 'PostgreSQL',
  javascript: 'JavaScript',
  'node.js': 'Node.js',
  typescript: 'TypeScript',
  'c++': 'C++',
  'c#': 'C#',
  sap: 'SAP',
  quickbooks: 'QuickBooks',
  autocad: 'AutoCAD',
  'microsoft word': 'Microsoft Word',
};
function display(item: EvidenceItem) {
  return terms[item.label] || item.label.replace(/^[a-z]/, (c) => c.toUpperCase());
}
function advice(item: EvidenceItem) {
  const name = display(item);
  if (item.state === 'missing_evidence')
    return item.importance === 'preferred'
      ? name + ' is optional. Leave it out if you haven’t used it.'
      : 'We couldn’t verify ' + name + '. Add it only if you can back it up.';
  if (item.state === 'ambiguous' && item.kind === 'skill' && item.rationale.startsWith('Mentioned,'))
    return 'If you’ve used ' + name + ' on a project, add one example of what you did.';
  return name + ' — ' + item.rationale;
}
function Source({ id, part, item }: { id: string; part: 'resume' | 'job'; item?: EvidenceItem }) {
  const [text, setText] = useState<string | null>();
  useEffect(() => {
    let active = true;
    resumeApi
      .getScanSource(id, part)
      .then((value) => {
        if (!active) return;
        if (!item) {
          setText(value);
          return;
        }
        const lines = value
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        const excerpts = item.resumeSpanIds?.flatMap((span) => {
          const index = /^span-(\d+)$/.exec(span);
          return index && lines[Number(index[1]) - 1] ? [lines[Number(index[1]) - 1]] : [];
        });
        setText(excerpts?.join('\n\n') || null);
      })
      .catch(() => {
        if (active) setText(null);
      });
    return () => {
      active = false;
    };
  }, [id, item, part]);
  return (
    <>
      <h2 id="scan-dialog">{item ? display(item) : part === 'job' ? 'Job description' : 'Resume text'}</h2>
      {text ? (
        <div data-clarity-mask="true" className="source">
          {text}
        </div>
      ) : text === null ? (
        <p role="alert">This source is unavailable. Your saved results are unchanged.</p>
      ) : (
        <p role="status">Loading…</p>
      )}
    </>
  );
}
function requirementStatus(item: EvidenceItem) {
  if (item.state === 'supported') return 'Supported';
  if (item.state === 'ambiguous') return 'Needs detail';
  if (item.state === 'missing_wording') return 'Check wording';
  return 'Not found';
}

export function ScanReview({
  scan,
  access,
  actions,
  legacy,
  management,
}: {
  scan: ResumeScan;
  access: ScanAccess | null | undefined;
  actions: ReactNode;
  legacy: ReactNode;
  management: ReactNode;
}) {
  const { session } = useSessionState();
  const [view, setView] = useState<View>();
  const [excerpt, setExcerpt] = useState<EvidenceItem>();
  const dialog = useRef<HTMLDialogElement>(null);
  const modern = scan.scoreKind === 'structure';
  const enhanced=!!access?.v3 && modern && !!scan.recheck;
  const job = scan.jobDescriptionStatus === 'AVAILABLE';
  const rows = scan.evidence || [];
  const required = rows.filter((r) => r.importance === 'required' && r.kind === 'skill');
  const count = required.filter((r) => r.state === 'supported').length;
  const priority = (item: EvidenceItem) =>
    (item.state === 'supported' ? 10 : 0) +
    (item.importance === 'preferred' ? 4 : item.importance === 'required' ? 0 : 2) +
    (item.state === 'ambiguous' ? 0 : 1);
  const sorted = [...rows].sort((a, b) => priority(a) - priority(b));
  const first = sorted.find((r) => r.state !== 'supported');
  const issue = scan.issues?.[0];
  const guidance =
    modern && first
      ? advice(first)
      : issue?.detail ||
        (!job
          ? 'Use a job description to compare your experience with a specific role.'
          : modern && rows.length
            ? 'Keep your strongest examples and check that each claim is accurate.'
            : 'Review your saved findings below.');
  const description = !modern ? (
    'Your saved scan and its original findings.'
  ) : !job ? (
    enhanced && scan.structure ? `We found ${scan.structure.sections.length} sections and ${scan.structure.bullets} bullet points. Your score measures resume structure only.` : 'A structure review without a target job.'
  ) : required.length ? (
    <>
      Your resume shows experience with{' '}
      <b>
        {count} of {required.length}
      </b>{' '}
      required {required.length === 1 ? 'skill' : 'skills'}.
    </>
  ) : rows.length ? (
    'Compare your experience with the job requirements.'
  ) : (
    'No individual requirements were identified for this job.'
  );
  const paid = access?.paid && !access.review;
  const free = access?.paid === false && !access.review;
  const score = scan.diagnosticScore;
  const close = () => {
    dialog.current?.close();
    setView(undefined);
  };
  useEffect(() => {
    const el = dialog.current;
    if (view && el && !el.open) el.showModal();
  }, [view]);
  const nav = (
    <>
      <a href="#overview" onClick={close}>
        Overview
      </a>
      <a href="#resume-evidence-map" onClick={close}>
        {job ? 'Job requirements' : 'Diagnostics'}
      </a>
      <a href="#sample" onClick={close}>
        {enhanced?'Score details':'Sample edit'}
      </a>
    </>
  );
  const purchase = access?.v3 ? <Link className="cta" href="/pricing">Compare plans <Icon name="ArrowRight"/></Link> : (
    <button className="cta" onClick={() => setView('pack')}>
      Tailor my resume{session && !session.user ? ' · $19.99' : ''}
      <Icon name="ArrowRight" />
    </button>
  );
  const version = access?.scans.find((r) => r.id === scan.id)?.version;
  return (
    <main id="main" className={enhanced?'atsReview compactReview':'atsReview'} data-clarity-mask="true">
      <div className="hero" id="overview">
        <header className="wrap">
          <Link className="logo" href="/">
            <Image unoptimized src="/home/mark.webp" width="38" height="33" alt="" />
            AI Career Test
          </Link>
          <nav>{nav}</nav>
          {session && !session.user ? (
            <a
              className="plain"
              href={
                '/v1/auth/google/start?return_to=' +
                encodeURIComponent('/ats-resume-checker/scan/' + encodeURIComponent(scan.id))
              }
            >
              Sign in <Icon name="ArrowUpRight" />
            </a>
          ) : (
            <Link className="plain" href="/workspace?tab=resume">
              Workspace <Icon name="ArrowUpRight" />
            </Link>
          )}
          <button className="ico" aria-label="Open menu" onClick={() => setView('menu')}>
            <Icon name="Bars3" />
          </button>
        </header>
        <div className="wrap heroGrid">
          <div className="intro">
            <h1>
              Your resume{' '}
              <span>
                review
                <svg aria-hidden="true" className="stroke" viewBox="0 0 200 15" preserveAspectRatio="none">
                  <path d="M3 9Q87 -6 196 8 Q203 12 195 13 Q94 5 5 14 Q-2 14 3 9" fill="#f47b2c" />
                </svg>
              </span>
            </h1>
            <p>{description}</p>
          </div>
          <section className="report">
            <div className="rays" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <div className="top">
              <div>
                <small>{job ? 'Target role' : 'General scan'}</small>
                <h2>{job ? scan.jobTitle || 'Job description' : 'Your resume'}</h2>
                <button className="text" onClick={() => setView(job ? 'job' : 'resume')}>
                  {job ? 'View job' : 'View resume'}
                  <Icon name="ArrowUpRight" />
                </button>
              </div>
              <Image unoptimized width={1729} height={910} src="/home/finder.webp" alt="" />
            </div>
            {typeof score === 'number' && (
              <>
                <button className="meter" onClick={() => setView('score')}>
                  <span>
                    {modern ? 'Resume structure' : 'Saved diagnostic'} <Icon name="InformationCircle" />
                  </span>
                  <b>
                    {score}
                    <em>{modern ? '/100' : '%'}</em>
                  </b>
                </button>
                <div className="track">
                  <i style={{ width: Math.min(100, Math.max(0, score)) + '%' }} />
                </div>
              </>
            )}
            <div className="tip">
              <Icon name="LightBulb" />
              <div>
                <h3>{first || issue ? 'What to improve' : 'Next step'}</h3>
                <p>{guidance}</p>
              </div>
            </div>
          </section>
          <div className="actions">
            {enhanced && free ? <>
              <a className="cta" href={!job && !scan.recheck?.child?'#compare-job':'#resume-evidence-map'}>{!job && !scan.recheck?.child?'Compare with a job':'Review findings'} <Icon name="ArrowDown"/></a>
              <a href="#sample">See score details</a></> : free ? (
              purchase
            ) : access?.review ? (
              <p>
                Credits need review. <Link href="/support">Contact support</Link>
              </p>
            ) : paid ? (
              actions
            ) : access === null ? (
              <p>
                Access unavailable. <Link href="/workspace?tab=resume">Check my pack</Link>
              </p>
            ) : (
              <p>Checking access…</p>
            )}
            {free && !enhanced && (
              <a href="#sample">
                See a sample edit <Icon name="ArrowDown" />
              </a>
            )}
          </div>
        </div>
      </div>
      <div className="reading">
        <section id="resume-evidence-map">
          <div className="row">
            <h2>
              {!modern
                ? 'Requirements and source support'
                : !job
                  ? 'Resume checks'
                  : rows.some((r) => r.kind !== 'skill')
                    ? 'Job requirements'
                    : 'Job skills'}
            </h2>
            <button className="text" onClick={() => setView('resume')}>
              Resume text <Icon name="DocumentText" />
            </button>
          </div>
          {scan.issues?.map((i) => (
            <div className="finding" key={i.id}>
              <strong>{i.title}</strong>
              <p>{i.detail}</p>
            </div>
          ))}
          {modern
            ? sorted.map((r, i) => (
                <details key={r.id} open={i === 0}>
                  <summary>
                    <strong>{display(r)}</strong>
                    <span
                      className={
                        'status ' + (r.state === 'supported' ? '' : r.importance === 'preferred' ? 's4' : 's0')
                      }
                    >
                      <Icon
                        name={r.state === 'supported' ? 'Check' : r.state === 'ambiguous' ? 'Pencil' : 'Minus'}
                      />
                      {requirementStatus(r)}
                    </span>
                    <Icon name="ChevronDown" />
                  </summary>
                  <div className="note">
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
                    {!!r.resumeSpanIds?.length && (
                      <button
                        className="text"
                        onClick={() => {
                          setExcerpt(r);
                          setView('excerpt');
                        }}
                      >
                        View source <Icon name="DocumentText" />
                      </button>
                    )}
                  </div>
                </details>
              ))
            : legacy}
          {enhanced && !job && !scan.issues?.length && <p>No missing-section or contact warnings. See the breakdown for ways to improve clarity.</p>}
          {modern && (!enhanced||job) && !rows.length && !scan.issues?.length && (
            <p>{job ? 'No job requirements to display.' : 'No structural issues flagged.'}</p>
          )}
        </section>
        {enhanced ? <FreeReview scan={scan} paid={!!paid}/> : <section id="sample">
          <h2>Sample edit</h2>
          <p>Example only. Keep your own facts and figures.</p>
          <div className="edits">
            <div>
              <small>Original</small>Reduced reporting time by 25% using SQL.
            </div>
            <div>
              <small>Sample edit</small>Used <b>SQL</b> to cut reporting time by <b>25%</b>.
            </div>
          </div>
          {free ? (
            purchase
          ) : paid ? (
            <a className="text" href="#overview">
              Back to my review
            </a>
          ) : null}
        </section>}
        {management}
      </div>
      <footer className="wrap">
        <span>
          <Icon name="LockClosed" /> Private scan
        </span>
        {paid && version && (
          <Link
            className="text"
            href={
              '/ats-resume-checker/scan/' +
              encodeURIComponent(scan.id) +
              '/versions/' +
              encodeURIComponent(version)
            }
          >
            Latest version
          </Link>
        )}
        <Link className="text" href="/workspace?tab=resume">
          My scans
        </Link>
        <Link className="text" href="/ats-resume-checker">
          New scan
        </Link>
      </footer>
      <dialog
        ref={dialog}
        aria-labelledby="scan-dialog"
        className={view === 'pack' ? 'deal' : ''}
        onClose={() => setView(undefined)}
      >
        <button className="ico" onClick={close} aria-label="Close">
          <Icon name="XMark" />
        </button>
        {view === 'menu' && (
          <>
            <h2 id="scan-dialog">Resume review</h2>
            <nav>{nav}</nav>
          </>
        )}
        {view === 'score' && (
          <>
            <h2 id="scan-dialog">{modern ? 'Resume structure' : 'Saved diagnostic'}</h2>
            <p>
              {modern
                ? 'Based on detected sections, email, bullet points and measurable results.'
                : 'This scan retains its original score.'}{' '}
              This is not an employer’s ATS score or a prediction of interview chances.
            </p>
          </>
        )}
        {view === 'pack' && free && <ScanPurchase id={scan.id} close={close} />}
        {(view === 'job' || view === 'resume' || view === 'excerpt') && (
          <Source
            id={scan.id}
            part={view === 'job' ? 'job' : 'resume'}
            item={view === 'excerpt' ? excerpt : undefined}
          />
        )}
      </dialog>
    </main>
  );
}
