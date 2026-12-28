import { reviewChecks } from '@/lib/builder-writing';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { plain, readDraft, type Draft, type Draw } from '@/lib/builder-model';
import type { Signals } from '@/lib/builder-guide';
import { Paper } from './Shared';
import type { Engine } from './local';
import type { LineChoice } from '@/lib/builder-coach';
import { position } from '@/lib/builder-model';

type Row = {
  key: string;
  label: string;
  before: string;
  after: string;
  reason: string;
  job?: number;
  apply: (d: Draft, value: string) => Draft;
};
function compare(base: Draft, version: Draft, reasons: Record<string, string>, omit: string[]) {
  const rows: Row[] = [];
  for (const key of [
    'role',
    'summary',
    'projects',
    'skills',
    'education',
    'contact',
    'certifications',
    'other',
  ] as const) {
    if (base[key] === version[key]) continue;
    rows.push({
      key,
      label: {
        role: 'Headline',
        summary: 'Summary',
        projects: 'Projects',
        skills: 'Skills',
        education: 'Education',
        contact: 'Contact details',
        certifications: 'Certifications',
        other: 'Additional information',
      }[key],
      before: base[key],
      after: version[key],
      reason: reasons[key] || 'Reflects your inputs and selection.',
      apply: (d, v) => ({ ...d, [key]: v }),
    });
  }
  const jobs = [...version.jobs];
  let cursor = 0;
  base.jobs.forEach((j, i) => {
    const k = omit.includes('role-' + i) ? -1 : cursor;
    const removed = k < 0;
    if (!removed) cursor = k + 1;
    if (!removed && jobs[k].lines === j.lines) return;
    const key = 'job' + i;
    rows.push({
      key,
      job: i,
      label: [j.title, j.company].filter(Boolean).join(' · ') || 'Experience ' + (i + 1),
      before: j.lines,
      after: removed ? '' : jobs[k].lines,
      reason: removed ? 'Hidden in this copy.' : reasons['job' + k] || reasons.jobs || 'Uses your selected experience.',
      apply: (d, value) => ({ ...d, jobs: d.jobs.map((v, n) => (n === i ? { ...v, lines: value } : v)) }),
    });
  });
  return rows;
}
export function Review({
  base,
  version,
  posting,
  reasons,
  signals,
  engine,
  back,
  finish,
  ai,
  omit,
  sources,
  choices,
  summaries,
  enriched,
}: {
  base: Draft;
  version: Draft;
  posting: string;
  reasons: Record<string, string>;
  signals: Signals;
  engine: Engine;
  back: () => void;
  finish: (d: Draft) => void;
  ai: boolean;
  omit: string[];
  enriched?: string;
  choices?: Record<string, LineChoice[]>;
  summaries?: string[];
  sources?: Record<string, string[]>;
}) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [kept, setKept] = useState<string[]>([]);
  const [tab, setTab] = useState<'Changes' | 'Preview' | 'Original'>('Changes');
  const [title, setTitle] = useState(version.title);
  const rows = useMemo(() => compare(base, version, reasons, omit), [base, version, reasons, omit]);
  const selectedKey = useCallback(
    (row: Row) => {
      if (row.job === undefined) return row.key;
      if (omit.includes('role-' + row.job)) return '';
      return 'job' + (row.job - omit.filter((v) => v.startsWith('role-') && Number(v.slice(5)) < row.job!).length);
    },
    [omit],
  );
  const hideEnriched =
    !!enriched &&
    [...skipped, ...kept, ...Object.keys(values)].some(
      (k) => k.startsWith('job') || k.startsWith('projects') || k === 'education',
    );
  const available = useMemo(
    () => summaries?.filter((s) => !hideEnriched || s !== enriched),
    [summaries, hideEnriched, enriched],
  );
  const effective = useCallback(
    (row: Row) => {
      if (row.key === 'summary' && hideEnriched && (values.summary ?? row.after) === enriched)
        return available?.[0] ?? row.before;
      if (values[row.key] !== undefined) return values[row.key];
      const options = choices?.[selectedKey(row)];
      if (!options || !kept.some((v) => v.startsWith(row.key + ':'))) return row.after;
      return options
        .map((item, i) => (kept.includes(row.key + ':' + i) ? item.before : item.after))
        .filter((v, i) => v || !options[i].after)
        .join('\n')
        .trim();
    },
    [hideEnriched, values, enriched, available, choices, selectedKey, kept],
  );
  const final = useMemo(() => {
    let d = {
      ...base,
      emphasis: !rows.length || rows.some((r) => !skipped.includes(r.key)) ? version.emphasis : base.emphasis,
    };
    const removed = new Set<number>();
    for (const r of rows) {
      if (skipped.includes(r.key)) continue;
      const value = effective(r);
      if (!value && r.job !== undefined && omit.includes('role-' + r.job)) removed.add(r.job);
      d = r.apply(d, value);
    }
    const jobs = d.jobs.filter((_, i) => !removed.has(i));
    try {
      return readDraft({ ...d, jobs: jobs.length ? jobs : [position()], title: title.trim() || version.title });
    } catch {
      return null;
    }
  }, [base, rows, skipped, title, version, omit, effective]);
  const [render, setRender] = useState<{
    input: Draft;
    pages?: Draw[][];
    score?: number;
    skills?: { term: string; state: string }[];
    error?: string;
  }>();
  useEffect(() => {
    if (!final) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const r = await engine.run({ type: 'render', draft: final });
        if (!('pdf' in r) || !alive) return;
        setRender({ input: final, pages: r.pages });
        try {
          const c = await engine.run({ type: 'check', pdf: r.pdf, job: posting });
          if (alive && 'score' in c) setRender({ input: final, pages: r.pages, score: c.score, skills: c.skills });
        } catch {
          if (alive)
            setRender({ input: final, pages: r.pages, error: 'Could not verify the PDF text. Check the preview.' });
        }
      } catch {
        if (alive) setRender({ input: final, error: 'Preview unavailable. Edit your text or return to details.' });
      }
    }, 260);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [engine, final, posting]);
  const quality = final ? reviewChecks(final, base) : [];
  const pdf = render?.input === final ? render : undefined;
  const gaps = pdf?.skills?.filter((x) => x.state !== 'supported') || [];
  function sourceLines(row: Row) {
    if (row.job === undefined) return sources?.[row.key];
    if (omit.includes('role-' + row.job)) return;
    const index = row.job - omit.filter((v) => v.startsWith('role-') && Number(v.slice(5)) < row.job!).length;
    return sources?.['job' + index];
  }
  const used = rows.filter((r) => !skipped.includes(r.key));
  return (
    <>
      <div className="gfIntro" tabIndex={-1} data-step>
        <b>{rows.length ? (ai ? 'Review your AI draft' : 'Review your draft') : 'Your original wording is ready'}</b>
        <p aria-live="polite">
          {pdf?.error ||
            (!final
              ? 'Shorten your text to fit 24,000 characters.'
              : pdf?.score === undefined
                ? 'Checking your PDF…'
                : 'PDF structure ' +
                  pdf.score +
                  '/100' +
                  (pdf.skills?.length
                    ? ' · ' +
                      (pdf.skills.length - gaps.length) +
                      ' of ' +
                      pdf.skills.length +
                      ' required skills supported'
                    : ''))}
        </p>
        {final && final.emphasis !== 'experience' && (
          <p>Leading section · {final.emphasis === 'projects' ? 'Projects' : final.emphasis === 'skills' ? 'Skills' : 'Education'}</p>
        )}
        {quality.length > 0 && (
          <details className="gfChecks">
            <summary>
              {quality.length} {quality.length === 1 ? 'item' : 'items'} to review
            </summary>
            <ul>
              {quality.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </details>
        )}
        {!!gaps.length && <p>Still to check · {gaps.map((x) => x.term).join(', ')}</p>}
        {signals.required > 0 &&
          pdf?.skills &&
          (signals.supported !== pdf.skills.length - gaps.length || signals.required !== pdf.skills.length) && (
            <p>
              Before editing · {signals.supported} of {signals.required} required skills supported
            </p>
          )}
      </div>
      <label className="field">
        Version name
        <input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="gfType">
        {(['Changes', 'Preview', 'Original'] as const).map((n) => (
          <button type="button" key={n} aria-pressed={tab === n} onClick={() => setTab(n)}>
            {n}
          </button>
        ))}
      </div>
      {tab === 'Original' ? (
        <div className="gfSource">{plain(base)}</div>
      ) : tab === 'Preview' ? (
        <div className="gfPaper">{pdf?.pages && <Paper pages={pdf.pages} />}</div>
      ) : (
        <>
          {rows.length > 0 ? (
            <div className="row split">
              <strong>
                {used.length} of {rows.length} selected
              </strong>
              <button
                className="link"
                onClick={() => {
                  setConfirmed(false);
                  setSkipped(used.length ? rows.map((r) => r.key) : []);
                }}
              >
                {used.length ? 'Keep all originals' : 'Select all'}
              </button>
            </div>
          ) : (
            <p>No edits suggested. You can still customize the layout and export.</p>
          )}
          {rows.map((row) => {
            const lines = choices?.[selectedKey(row)];
            const interactive =
              lines &&
              values[row.key] === undefined &&
              !skipped.includes(row.key) &&
              lines.some((v) => v.before !== v.after);
            return (
              <section className="gfChange" key={row.key}>
                <label>
                  <input
                    type="checkbox"
                    checked={!skipped.includes(row.key)}
                    onChange={(e) => {
                      setConfirmed(false);
                      setSkipped(e.target.checked ? skipped.filter((x) => x !== row.key) : [...skipped, row.key]);
                    }}
                  />
                  {row.label}
                </label>
                <p className="gfReason">{row.reason}</p>
                {!!sourceLines(row)?.length && (
                  <details className="gfDetails">
                    <summary>Check supporting lines</summary>
                    {sourceLines(row)!.map((value, i) => (
                      <p key={i}>{value}</p>
                    ))}
                  </details>
                )}
                <div className={'gfPair ' + (!row.before ? 'only' : '')}>
                  {row.before && (
                    <div>
                      <b>Original</b>
                      <p>{row.before}</p>
                    </div>
                  )}
                  <div className={skipped.includes(row.key) ? '' : 'active'}>
                    <b>{skipped.includes(row.key) ? 'Original kept' : 'Proposed'}</b>
                    {row.key === 'summary' && available && available.length > 1 && !skipped.includes(row.key) && (
                      <div className="gfAlternates">
                        {available.map((s, i) => (
                          <button
                            type="button"
                            key={i}
                            aria-pressed={effective(row) === s}
                            onClick={() => {
                              setConfirmed(false);
                              setValues({ ...values, summary: s });
                            }}
                          >
                            {s === row.before
                              ? 'Original'
                              : s === enriched
                                ? 'With details'
                                : i === 0 || (i === 1 && !!enriched && !hideEnriched)
                                  ? 'Overview'
                                  : 'Alternative ' + i}
                          </button>
                        ))}
                      </div>
                    )}
                    {interactive ? (
                      lines.map((item, i) => {
                        const id = row.key + ':' + i;
                        const restored = kept.includes(id);
                        if (!item.after) return null;
                        return (
                          <div key={id} className="gfLine">
                            {restored ? item.before || <mark>Omitted</mark> : item.after}
                            {item.before !== item.after && (
                              <>
                                <small>{item.reason}</small>
                                <button
                                  type="button"
                                  className="link"
                                  aria-pressed={restored}
                                  onClick={() => {
                                    setConfirmed(false);
                                    setKept(restored ? kept.filter((v) => v !== id) : [...kept, id]);
                                  }}
                                >
                                  {restored ? 'Use suggestion' : item.before ? 'Keep original line' : 'Omit addition'}
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <p>{skipped.includes(row.key) ? row.before : effective(row) || 'Hidden in this version'}</p>
                    )}
                    <details>
                      <summary>Edit wording</summary>
                      <textarea
                        aria-label={'Edit ' + row.label}
                        value={effective(row)}
                        onChange={(e) => {
                          setConfirmed(false);
                          setValues({ ...values, [row.key]: e.target.value });
                          setSkipped(skipped.filter((x) => x !== row.key));
                        }}
                      />
                      {values[row.key] !== undefined && (
                        <button
                          type="button"
                          className="link"
                          onClick={() => {
                            const next = { ...values };
                            delete next[row.key];
                            setValues(next);
                            setConfirmed(false);
                          }}
                        >
                          Reset wording
                        </button>
                      )}
                    </details>
                  </div>
                </div>
              </section>
            );
          })}
        </>
      )}
      <div className="gfConfirmFoot">
        {' '}
        {ai && used.length > 0 && (
          <label className="gfSelect">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />I checked the
            selected claims against my experience.
          </label>
        )}
        <div className="gfFoot">
          <button className="link" onClick={back}>
            Back to details
          </button>
          <button
            className="btn"
            disabled={!final || !plain(final).trim() || !title.trim() || (ai && !!used.length && !confirmed)}
            onClick={() => final && finish(final)}
          >
            {used.length ? 'Apply changes' : 'Keep original'}
          </button>
        </div>
      </div>
    </>
  );
}
