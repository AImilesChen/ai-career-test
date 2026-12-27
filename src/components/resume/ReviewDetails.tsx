'use client';
import Link from 'next/link';
import {passScan} from '../builder/local';
import { useEffect, useState } from 'react';
import { resumeApi, type ResumeScan, type ReviewExcerpts, type ReviewNote } from '@/lib/resume-api';
import { checks, differences, location } from './review-advice';
import { CompareLines } from './ReportBlocks';
import { ScanIcon } from './ScanIcon';

export function useReview(id: string) {
  const [snapshot, setSnapshot] = useState<{ id: string; data: ReviewExcerpts | null }>();
  const [hidden, hide] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    if (hidden) return;
    resumeApi
      .getReview(id)
      .then((data) => {
        if (live) setSnapshot({ id, data });
      })
      .catch(() => {
        if (live) setSnapshot({ id, data: null });
      });
    return () => {
      live = false;
    };
  }, [id, hidden, attempt]);
  return {
    data: !hidden && snapshot?.id === id ? snapshot.data : undefined,
    hidden,
    toggle: () => {
      setSnapshot(undefined);
      hide(!hidden);
    },
    retry: () => {
      setSnapshot(undefined);
      retry((n) => n + 1);
    },
  };
}
type ReviewState = ReturnType<typeof useReview>;
export function QuoteControl({ review }: { review: ReviewState }) {
  if (review.data === null)
    return (
      <button className="text link" onClick={review.retry}>
        Retry
      </button>
    );
  return (
    <button className="text link" aria-expanded={!review.hidden} onClick={review.toggle}>
      {review.hidden ? 'Show my lines' : 'Hide my lines'}
    </button>
  );
}
function Copy({ text }: { text: string }) {
  const [label, setLabel] = useState('Copy edit');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setLabel('Copied');
    } catch {
      setLabel('Select the text to copy');
    }
  }
  return (
    <button className="link copyEdit" onClick={copy} aria-live="polite">
      {label}
    </button>
  );
}
function Note({ note, number,scan }: { note: ReviewNote; number: number;scan?:ResumeScan }) {
  if (note.kind === 'keep')
    return (
      <article className="rvItem reviewNote rvKeep">
        <ScanIcon name="Check" />
        <div>
          <h3>{note.headline}</h3>
          <blockquote>{note.quote}</blockquote>
          <p>{note.reason}</p>
        </div>
      </article>
    );
  const topic =
    note.kind === 'clarify' &&
    /topic|update/i.test(note.headline) &&
    note.quote.match(/\b(findings|updates?|results?)\b/i);
  return (
    <article className="rvItem reviewNote">
      <div className="rvTopic">
        <span>{number}</span>
        <h3>{note.headline}</h3>
        <b>{note.location}</b>
      </div>
      <CompareLines
        left="Your line"
        before={
          topic && topic.index !== undefined ? (
            <>
              {note.quote.slice(0, topic.index)}
              <mark>{topic[0]}</mark>
              {note.quote.slice(topic.index + topic[0].length)}
            </>
          ) : (
            note.quote
          )
        }
        right={note.rewrite ? 'Suggested edit' : 'What to clarify'}
        after={note.rewrite || note.question || note.reason}
        action={note.rewrite && <Copy text={note.rewrite} />}
      />
      {(note.rewrite || note.question) && (
        <p>
          {note.reason}
          {topic &&
            ' Name the trend or issue you reported. Include a decision only if you know what happened next.'}
        </p>
      )}
      {scan&&<Link className="link rvEditLink" prefetch={false} href="/workspace/resumes/new?start=scan" onNavigate={()=>passScan(scan.id,!scan.recheck?.child&&!!(scan.recheck?.unlimited||scan.recheck?.left),note,scan.diagnosticScore,scan.jobDescriptionStatus==='AVAILABLE')}>Edit this line <span aria-hidden="true">→</span></Link>}
    </article>
  );
}
export function WritingReview({ scan, review }: { scan: ResumeScan; review: ReviewState }) {
  const warnings = checks(scan);
  const notes = review.data?.notes || [];
  const keep = notes.filter((n) => n.kind === 'keep');
  const edits = notes
    .filter((n) => n.kind !== 'keep')
    .sort(
      (a, b) =>
        Number(b.kind === 'clarify' && b.location !== 'Skills') -
        Number(a.kind === 'clarify' && a.location !== 'Skills'),
    );
  return (
    <>
      <section className="rvSection" id="writing-guide">
        <div className="rvRow">
          <h2>
            {scan.recheck?.child
              ? 'What still needs attention'
              : scan.jobDescriptionStatus === 'AVAILABLE'
                ? 'Writing improvements'
                : 'What to improve'}
          </h2>
          <QuoteControl review={review} />
        </div>
        <div className="rvPaper">
          {warnings.map(([title, detail]) => (
            <div className="rvItem" key={title}>
              <h3>{title}</h3>
              <p>{detail}</p>
            </div>
          ))}
          {review.hidden ? (
            <p className="rvItem">Your lines are hidden.</p>
          ) : review.data === undefined ? (
            <p className="rvItem" role="status">
              Finding examples in your resume…
            </p>
          ) : review.data === null ? (
            <div className="rvItem">
              <p role="alert">The original text is unavailable. Your saved checks are still here.</p>
              {scan.writing?.map((row) => (
                <p key={row.span}>
                  <b>{location(row)}</b> ·{' '}
                  {row.rule === 'impact'
                    ? 'Keep the measured outcome and its unit.'
                    : row.rule === 'dense'
                      ? 'Separate unrelated tasks.'
                      : row.rule === 'duty'
                        ? 'Identify the step you performed yourself.'
                        : 'Check the purpose of this example in your saved file.'}
                </p>
              ))}
            </div>
          ) : edits.length ? (
            edits.map((note, i) => <Note scan={scan} note={note} key={note.span} number={i + 1} />)
          ) : (
            !warnings.length && (
              <p className="rvItem">
                No specific edit surfaced. Open “View resume” to check that your experience and projects were
                read correctly.
              </p>
            )
          )}
        </div>
      </section>
      {!!keep.length && (
        <section className="rvSection">
          <h2>What to keep</h2>
          <div className="rvPaper">
            {keep.map((note, i) => (
              <Note note={note} key={note.span} number={i + 1} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// Match each side to its own authorized excerpts. Line numbers can move between revisions.
function excerpts(notes: ReviewNote[], lines?: number[]) {
  return notes
    .filter((n) => lines?.includes(n.span))
    .sort((a, b) => a.span - b.span)
    .map((n) => (
      <div key={n.span}>
        <strong>{n.location}</strong>
        <div>{n.quote}</div>
      </div>
    ));
}
export function RecheckSummary({
  scan,
  parentId,
  review,
}: {
  scan: ResumeScan;
  parentId?: string;
  review?: ReviewState;
}) {
  const [prior, setPrior] = useState<ResumeScan | null>();
  const [original, setOriginal] = useState<{ id: string; notes: ReviewNote[] }>();
  const show = !!review?.data && !!scan.revision?.oldLines?.length;
  useEffect(() => {
    if (!parentId) return;
    let live = true;
    resumeApi
      .getScan(parentId)
      .then((result) => {
        if (live) setPrior(result.id === parentId && result.scoreKind === 'structure' ? result : null);
      })
      .catch(() => {
        if (live) setPrior(null);
      });
    return () => {
      live = false;
    };
  }, [parentId]);
  const before = parentId && prior?.id === parentId ? prior : undefined;
  useEffect(() => {
    if (!show || !before) return;
    let live = true;
    resumeApi
      .getReview(before.id)
      .then((result) => {
        if (live) setOriginal({ id: before.id, notes: result.notes });
      })
      .catch(() => {
        if (live) setOriginal(undefined);
      });
    return () => {
      live = false;
    };
  }, [before, show]);
  const old =
    show && original && original.id === before?.id ? excerpts(original.notes, scan.revision?.oldLines) : [];
  const next = before && review?.data ? excerpts(review.data.notes, scan.revision?.newLines) : [];
  const changedRules = before && before.rulesVersion !== scan.rulesVersion;
  const same =
    before &&
    !changedRules &&
    typeof before.diagnosticScore === 'number' &&
    before.diagnosticScore === scan.diagnosticScore;
  const delta = before ? differences(before, scan) : [];
  const complete =
    old.length === 1 && next.length === 1 && scan.revision?.added === 1 && scan.revision.removed === 1;
  const changes = complete ? delta.filter(([title]) => !title.includes(' · ')) : delta;
  const identical =
    before?.checks?.length &&
    before.checks.length === scan.checks?.length &&
    before.checks.every((c) =>
      scan.checks?.some((s) => s.key === c.key && s.points === c.points && s.max === c.max),
    );
  return (
    <section className="rvSection" id="changes" aria-live="polite">
      <h2>Your revision</h2>
      <div className="rvPaper rvItem">
        {changedRules ? (
          <p>The scoring rules changed. Compare the text instead of the scores.</p>
        ) : (
          before &&
          typeof before.diagnosticScore === 'number' &&
          typeof scan.diagnosticScore === 'number' && (
            <h3>
              Structure · {before.diagnosticScore} → {scan.diagnosticScore}
            </h3>
          )
        )}
        {(!!old.length || !!next.length) && (
          <CompareLines
            left="Original"
            right="Revised"
            before={old.length ? old : null}
            after={next.length ? next : null}
          />
        )}
        {!!changes.length && (
          <dl className="rvChanges">
            {changes.map(([term, value]) => (
              <div className="rvRow" key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {!parentId || prior === null ? (
          <p>Original details unavailable. This review covers your revision.</p>
        ) : !before ? (
          <p>Comparing saved checks…</p>
        ) : same ? (
          <p>
            {identical
              ? 'Every structure check earned the same points. The wording can change without affecting those checks.'
              : 'The total stayed the same. Check the individual findings for changes.'}
          </p>
        ) : (
          !delta.length &&
          !changedRules && <p>There are no additional changes to compare in these saved checks.</p>
        )}
      </div>
    </section>
  );
}
