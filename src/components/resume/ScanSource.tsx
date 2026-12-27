import { useState, useEffect } from 'react';
import { resumeApi, type EvidenceItem } from '@/lib/resume-api';
import { display } from './review-advice';
export function Source({ id, part, item }: { id: string; part: 'resume' | 'job'; item?: EvidenceItem }) {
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
