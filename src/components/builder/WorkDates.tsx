import { useId, useState } from 'react';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
type Point = { year: number; month: number };
type Range = { start: Point; end: Point; current: boolean };
const none = { year: 0, month: 0 };
const blank: Range = { start: none, end: none, current: false };

function point(text: string): Point | undefined {
  if (!text) return none;
  const match = /^(?:([a-z]{3}) )?([12]\d{3})$/i.exec(text);
  if (!match) return;
  const month = match[1] ? months.findIndex((m) => m.toLowerCase() === match[1].toLowerCase()) + 1 : 0;
  if (match[1] && !month) return;
  return { year: Number(match[2]), month };
}

function ordered(start: Point, end: Point) {
  if (!start.year || !end.year) return true;
  return start.year < end.year || (start.year === end.year && (!start.month || !end.month || start.month <= end.month));
}

// Read existing values without rewriting them. Unrecognized dates keep their original text editor.
function parse(text: string): Range | undefined {
  const value = text.trim();
  if (!value) return blank;
  const parts = value.replace(/^Until /i, ' – ').split(/\s*[–—-]\s*/);
  if (parts.length > 2) return;
  const current = /^(present|current|ongoing|now)$/i.test(parts.at(-1)!);
  const start = point(current && parts.length === 1 ? '' : parts[0]);
  const end = point(current ? '' : parts[1] || '');
  if (start && end && ordered(start, end)) return { start, end, current };
}

function format(range: Range) {
  const label = ({ year, month }: Point) => year ? (month ? months[month - 1] + ' ' : '') + year : '';
  const from = label(range.start);
  const to = range.current ? 'Present' : label(range.end);
  if (!from && range.end.year && !range.current) return 'Until ' + to;
  return [from, to].filter(Boolean).join(' – ');
}

export function WorkDates({
  value, change, index, error,
}: {
  value: string;
  change: (value: string) => void;
  index: number;
  error?: string;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const parsed = editing ? undefined : parse(value);
  const [replace, setReplace] = useState<string>();
  const [previous, remember] = useState<{ value: string; end: Point }>();
  const range = parsed || blank;
  function toggleCurrent(current: boolean) {
    // Only restore the end date if this is still the same selection.
    const end = !current && previous?.value === value ? previous.end : none;
    const next = format({ ...range, current, end });
    remember(current ? { value: next, end: range.end } : undefined);
    setReplace(undefined);
    change(next);
  }
  const latest = Math.max(new Date().getFullYear() + 1, range.start.year, range.end.year);
  const earliest = Math.min(latest - 100, range.start.year || latest, range.end.year || latest);
  const role = 'Role ' + (index + 1);
  const put = (update: Partial<Range>) => {
    setReplace(undefined);
    remember(undefined);
    change(format({ ...range, ...update }));
  };
  function selects(key: 'start' | 'end') {
    const first = key === 'start';
    const title = first ? 'Start' : 'End';
    const item = range[key];
    const valid = (p: Point) => first ? ordered(p, range.end) : ordered(range.start, p);
    const yearPoint = (year: number) => {
      const next = { year, month: item.month };
      return year ? next : { year, month: 0 };
    };
    return (
      <div className="datePair" role="group" aria-label={title + ' date'}>
        <b>{title} date</b>
        <select
          aria-label={title + ' year'}
          value={item.year || ''}
          onChange={(e) => put({ [key]: yearPoint(Number(e.target.value)) })}
        >
          <option value="">Year</option>
          {Array.from({ length: latest - earliest + 1 }, (_, i) => latest - i)
            .filter((year) => valid(yearPoint(year)))
            .map((year) => <option key={year}>{year}</option>)}
        </select>
        <select
          aria-label={title + ' month'}
          value={item.month || ''}
          disabled={!item.year}
          onChange={(e) => put({ [key]: { ...item, month: Number(e.target.value) } })}
        >
          <option value="">Month</option>
          {months.map((month, i) => (
            <option key={month} disabled={!valid({ ...item, month: i + 1 })} value={i + 1}>{month}</option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <div role="group" aria-label={role + ' dates'} className="workDates" data-role-dates={index}>
      {!parsed && (
        <div className="legacyDates">
          <label>
            Dates
            <input
              value={value}
              onFocus={() => setEditing(true)}
              onBlur={() => setEditing(false)}
              onChange={(e) => change(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? id : undefined}
            />
          </label>
          <button type="button" className="text" onClick={() => setReplace(replace === value ? undefined : value)}>
            {replace === value ? 'Keep original dates' : 'Choose dates'}
          </button>
        </div>
      )}
      {(parsed || replace === value) && (
        <>
          <div className="dateGrid">
            {selects('start')}
            {!range.current && selects('end')}
          </div>
          <label className="currentJob">
            <input type="checkbox" checked={range.current} onChange={(e) => toggleCurrent(e.target.checked)} />
            I still work here
          </label>
        </>
      )}
      {error && <p id={id} className="error" role="alert">{error}</p>}
    </div>
  );
}
