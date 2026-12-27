'use client';
import { useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { TailoringSet } from '@/lib/resume-api';
import { scanPath } from './ScanAccess';
import { Source } from './ScanSource';
import { ScanIcon as Icon } from './ScanIcon';
import './resume-result.css';
import './review-workspace.css';

// Display only. Authorization and usage are checked again by each service.
export const includedExports = 2147483647;
export function ReviewWorkspace({
  id,
  edit = false,
  preview,
  children,
}: {
  id: string;
  edit?: boolean;
  preview: ReactNode;
  children: ReactNode;
}) {
  const [part, show] = useState<'resume' | 'job' | 'preview'>();
  const modal = useRef<HTMLDialogElement>(null);
  function view(p: 'resume' | 'job' | 'preview') {
    show(p);
    modal.current?.showModal();
  }
  return (
    <main id="main" className="resumeP2 workP2" data-clarity-mask="true">
      <header className="top">
        <div>
          <Link className="logo" href="/">
            <Image unoptimized src="/home/mark.webp" width={37} height={32} alt="" />
            AI Career Test
          </Link>
          <Link href={scanPath(id)}>
            Back to review <Icon name="ArrowUpRight" />
          </Link>
        </div>
      </header>
      <div className="wrap">
        <div className="titlebar">
          <div>
            <h1>
              {edit ? 'Review your ' : 'Your updated '}
              <span className="stroke">
                {edit ? 'edits' : 'resume'}
                <svg aria-hidden="true" viewBox="0 0 200 15" preserveAspectRatio="none">
                  <path d="M3 9Q87 -6 196 8 Q203 12 195 13 Q94 5 5 14 Q-2 14 3 9" fill="#f47b2c" />
                </svg>
              </span>
            </h1>
            {edit && (
              <div className="meta">
                <button onClick={() => view('resume')}>
                  <Icon name="DocumentText" />
                  View resume
                </button>
                <button onClick={() => view('job')}>
                  Job description <Icon name="ArrowUpRight" />
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="workGrid">
          <div className="box deskPaper">{preview}</div>
          <div className="box workPanel">
            <button className="mobileOnly link" onClick={() => view('preview')}>
              {edit ? 'View source' : 'Preview resume'} <Icon name="ArrowUpRight" />
            </button>
            {children}
          </div>
        </div>
      </div>
      <dialog
        className="workPreview"
        ref={modal}
        onClose={() => show(undefined)}
        aria-label="Document preview"
      >
        <button className="x" aria-label="Close" onClick={() => modal.current?.close()}>
          <Icon name="XMark" />
        </button>
        {part === 'preview' ? preview : part && <Source id={id} part={part} />}
      </dialog>
    </main>
  );
}
export function ReviewEdits({
  data,
  busy,
  decide,
  feedback,
}: {
  data: TailoringSet;
  busy: string;
  decide: (id: string, d: 'accept' | 'reject') => Promise<void>;
  feedback: ReactNode;
}) {
  const rows = data.suggestions;
  const [index, go] = useState(() =>
    Math.max(
      0,
      rows.findIndex((r) => r.decision === 'proposed'),
    ),
  );
  const item = rows[index];
  const reviewed = rows.filter((r) => r.decision !== 'proposed').length;
  const path = scanPath(data.scanId);
  const preview = (
    <section>
      <h2>Resume excerpts</h2>
      {rows.map((r, i) => (
        <blockquote key={r.id} className={i === index ? 'selected' : ''}>
          {r.sourceText}
        </blockquote>
      ))}
    </section>
  );
  return (
    <ReviewWorkspace id={data.scanId} edit preview={preview}>
      <div aria-live="polite">
        <strong>
          Suggestion {index + 1} of {rows.length}
        </strong>
        <div className="segments" aria-hidden="true">
          {rows.map((r, i) => (
            <i
              key={r.id}
              style={{ background: r.decision !== 'proposed' || i === index ? '#006848' : '#d7e0d6' }}
            />
          ))}
        </div>
        <p>
          <b>Original</b>
          {item.sourceText}
        </p>
        <div className="pattern">
          <b>Suggested edit</b>
          {item.proposedText}
        </div>
        <p>{item.rationale}</p>
        {!item.resumeSpanIds.length && <p>No source found. Keep the original.</p>}
      </div>
      {feedback}
      {item.decision === 'proposed' ? (
        <div className="pairChoice">
          <button className="outline" disabled={!!busy} onClick={() => void decide(item.id, 'reject')}>
            Keep original
          </button>
          <button
            className="primary"
            disabled={!!busy || !item.resumeSpanIds.length}
            onClick={() => void decide(item.id, 'accept')}
          >
            {busy ? 'Saving…' : 'Accept edit'}
          </button>
        </div>
      ) : (
        <strong role="status">{item.decision === 'accepted' ? 'Edit accepted' : 'Original kept'}</strong>
      )}
      <div className="workNav">
        <button className="link" disabled={!!busy || index === 0} onClick={() => go(index - 1)}>
          Previous
        </button>
        <span>{reviewed} reviewed</span>
        <button className="link" disabled={!!busy || index === rows.length - 1} onClick={() => go(index + 1)}>
          Next
        </button>
      </div>
      {reviewed === rows.length && data.versionId && (
        <Link className="primary wide" href={path + '/versions/' + encodeURIComponent(data.versionId)}>
          Preview &amp; export <Icon name="ArrowRight" />
        </Link>
      )}
    </ReviewWorkspace>
  );
}
