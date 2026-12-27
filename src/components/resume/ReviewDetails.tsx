'use client';
import { useEffect, useState } from 'react';
import { resumeApi, type ResumeScan } from '@/lib/resume-api';
import { inspectWriting, type WritingLine } from '@/lib/resume-writing';
import { checks, differences, draftFor, location, writingTips } from './review-advice';
import { ScanIcon } from './ScanIcon';

export function WritingReview({ scan, lines }: { scan: ResumeScan; lines?: React.Ref<HTMLButtonElement> }) {
  const [rows, setRows] = useState(scan.writing);
  const [examples, setExamples] = useState<Map<number, string>>();
  const [state, setState] = useState<'idle' | 'pending' | 'missing'>('idle');
  const warnings = checks(scan);
  const facts = scan.structure;
  async function readLines() {
    if (examples) {
      setExamples(undefined);
      return;
    }
    setState('pending');
    try {
      const text = await resumeApi.getScanSource(scan.id, 'resume');
      const lines = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const found = inspectWriting(text);
      setRows(found);
      setExamples(new Map(found.map((r) => [r.span, lines[r.span - 1]])));
      setState('idle');
    } catch {
      setState('missing');
    }
  }
  const first = rows?.find((r) => r.rule !== 'impact');
  const keep = rows?.find((r) => r.rule === 'impact');
  function card(row: WritingLine) {
    const [heading, why, pattern] = writingTips[row.rule];
    const quote = examples?.get(row.span);
    const draft = draftFor(row, quote);
    const strong = row.rule === 'impact';
    return (
      <article className={strong ? 'proof positive' : 'proof'} key={row.span}>
        <div className="proofTag">
          <ScanIcon name={strong ? 'Check' : 'Pencil'} />
          {location(row)}
        </div>
        <h3>{heading}</h3>
        {quote && <blockquote>{quote}</blockquote>}
        <p>{why}</p>
        {pattern && (
          <div className="pattern">
            <small>
              {draft ? 'Suggested edit · fill in only what’s true' : 'Fill in with your own facts'}
            </small>
            {(draft || pattern)
              .split(/(\[[^\]]+\])/)
              .map((part, i) => (part.startsWith('[') ? <mark key={i}>{part}</mark> : part))}
          </div>
        )}
      </article>
    );
  }

  return (
    <section className="writingGuide" id="writing-guide">
      <div className="row">
        <h2>What to edit</h2>
        {(!rows || rows.length > 0) && (
          <button
            ref={lines}
            className="text"
            onClick={readLines}
            disabled={state === 'pending'}
            aria-expanded={!!examples}
          >
            <ScanIcon name="DocumentText" />
            {examples ? 'Hide my lines' : state === 'pending' ? 'Loading…' : 'Show my lines'}
          </button>
        )}
      </div>
      {state === 'missing' && (
        <p role="alert">The original text is unavailable. Your saved checks are still here.</p>
      )}
      {warnings.map(([title, detail]) => (
        <div key={title} className="finding">
          <strong>{title}</strong>
          <p>{detail}</p>
        </div>
      ))}
      {!!rows?.length && (
        <div className="proofGrid">
          {first && card(first)}
          {keep &&
            (first ? (
              <details>
                <summary>
                  <strong>What to keep · {location(keep)}</strong>
                  <ScanIcon name="ChevronDown" />
                </summary>
                {card(keep)}
              </details>
            ) : (
              card(keep)
            ))}
        </div>
      )}
      {rows
        ?.filter((r) => r !== first && r !== keep)
        .map((row) => (
          <details key={row.span}>
            <summary>
              <strong>One more edit · {location(row)}</strong>
              <ScanIcon name="ChevronDown" />
            </summary>
            {card(row)}
          </details>
        ))}
      {!first && !keep && (
        <article className="proof">
          <h3>{facts?.bullets ? 'Check your opening bullet' : 'Make one example easy to find'}</h3>
          <p>
            {facts?.bullets
              ? 'Read the first bullet without its job title. Can a reader identify what you did and what changed? If either is unclear, name the task, your action and who used the result.'
              : 'We found no standard bullet markers. Check the extracted text first. Where you have work or projects to describe, put each contribution on its own line under Experience or Projects.'}
          </p>
          <div className="pattern">
            <small>Fill in with your own facts</small>[Action you took] [deliverable] for [audience], enabling
            [specific use].
          </div>
        </article>
      )}
    </section>
  );
}

export function RecheckSummary({ scan, parentId }: { scan: ResumeScan; parentId?: string }) {
  const [prior, setPrior] = useState<ResumeScan | null>();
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
  const delta = prior ? differences(prior, scan) : [];
  const previous = scan.recheck?.previous;
  return (
    <section className="revisionDiff" aria-live="polite">
      <h2 className="sr-only">What changed</h2>
      {typeof previous === 'number' && (
        <strong>
          Structure · {previous} → {scan.diagnosticScore}
        </strong>
      )}
      {delta.length > 0 ? (
        <dl>
          {delta.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>
          {!parentId || prior === null
            ? 'Original details unavailable. This review covers your revision.'
            : !prior
              ? 'Comparing saved checks…'
              : !prior.structure || !scan.structure
                ? 'The original has no comparable breakdown.'
                : 'No changes detected in the structure checks' +
                  (scan.jobDescriptionStatus === 'AVAILABLE' ? ' or job evidence' : '') +
                  '. Wording can change without affecting your score.'}
        </p>
      )}
    </section>
  );
}
