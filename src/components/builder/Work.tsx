import { useState } from 'react';
import { WorkDates } from './WorkDates';
import { RoleSearch } from './RoleSearch';
import { invalidJobDate, workGuide, ideas } from '@/lib/builder-interview';
import { type Position } from '@/lib/builder-model';
import { Field, Action } from './StudioControls';
export function Work({
  j,
  i,
  initial = false,
  jobs,
  change,
}: {
  j: Position;
  i: number;
  initial?: boolean;
  jobs: Position[];
  change: (items: Position[]) => void;
}) {
  const { example, topics } = workGuide(j.title);
  const [tip, setTip] = useState('');
  const put = (key: keyof Position, value: string) =>
    change(jobs.map((item, n) => (i === n ? { ...item, [key]: value } : item)));
  const inp = (key: keyof Position, title: string, rows?: number, placeholder?: string) => (
    <Field
      data-key={key === 'lines' ? 'position-' + i : undefined}
      title={title}
      rows={rows}
      placeholder={placeholder}
      v={j[key]}
      put={(v) => put(key, v)}
    />
  );
  return (
    <div key={i} className="job">
      <div className="row between">
        <b>Role {i + 1}</b>
        {jobs.length > 1 && (
          <Action
            c="text"
            onClick={() => {
              if (!Object.values(j).some(Boolean) || window.confirm('Remove this role?'))
                change(jobs.filter((_, n) => i !== n));
            }}
          >
            Remove
          </Action>
        )}
      </div>
      <div className="pair">
        <RoleSearch label="Job title" value={j.title} change={(title) => put('title', title)} />
        {inp('company', 'Company')}
      </div>
      <WorkDates
        key={jobs.length}
        index={i}
        value={j.dates}
        error={initial && invalidJobDate(j.dates, true) ? 'Choose dates or clear this field.' : undefined}
        change={(dates) => put('dates', dates)}
      />
      {inp(
        'lines',
        'What did you do?',
        initial ? 4 : 7,
        initial ? 'Example: ' + example : 'One responsibility or achievement per line',
      )}
      {initial && (
        <div className="workHints">
          <span>Ideas</span>
          {topics.map((t) => (
            <Action key={t} aria-pressed={t === tip} onClick={() => setTip(t === tip ? '' : t)}>
              {t}
            </Action>
          ))}
          {topics.includes(tip) && <p role="status">{ideas[tip]}</p>}
        </div>
      )}
    </div>
  );
}
