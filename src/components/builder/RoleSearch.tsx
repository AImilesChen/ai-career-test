import { useId, useMemo, useState } from 'react';
import catalog from '@/lib/occupation-index.json';
import { searchRoles } from '@/lib/builder-interview';

const commonTitles = [
  'Data Analyst', 'Software Engineer', 'Project Manager', 'Marketing Manager', 'Sales Representative',
  'Customer Service Representative', 'Product Manager', 'Operations Manager', 'Graphic Designer',
  'Administrative Assistant', 'Accountant', 'Registered Nurse', 'Teacher', 'UX Designer', 'Retail Associate',
];

export function RoleSearch({
  value, change, error, label = 'Target role',
}: {
  value: string;
  change: (title: string, code?: string) => void;
  label?: string;
  error?: string;
}) {
  const id = useId();
  const list = id + '-choices';
  const [open, show] = useState(false),
    [selected, select] = useState(-1);
  const choices = useMemo(() => {
    const query = value.trim().toLowerCase();
    const common = commonTitles.filter((title) => title.toLowerCase().includes(query))
      .map((title) => ({ title, code: undefined }));
    const matches = searchRoles(catalog, value);
    const items = query ? [...common.slice(0, 3), ...matches] : common;
    return items.filter((o, i) => o.title.toLowerCase() !== query && items.findIndex((v) => v.title === o.title) === i);
  }, [value]);
  const visible = open && choices.length > 0;
  function choose(i: number) {
    const item = choices[i];
    if (!item) return;
    change(item.title, item.code);
    show(false);
    select(-1);
  }
  return (
    <div className="roleLookup">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}
        role="combobox"
        aria-autocomplete="list"
        aria-controls={list}
        autoComplete="off"
        aria-expanded={visible}
        aria-activedescendant={visible && selected >= 0 ? list + '-' + selected : undefined}
        value={value}
        maxLength={100}
        placeholder="Select or type a title"
        onChange={(e) => {
          change(e.target.value);
          show(true);
          select(-1);
        }}
        onBlur={() => { show(false); select(-1); }}
        onClick={() => show(true)}
        onFocus={() => show(!error)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            show(false);
            select(-1);
          }
          if (choices.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            show(true);
            const next = e.key === 'ArrowDown' ? (selected + 1) % choices.length :
              selected <= 0 ? choices.length - 1 : selected - 1;
            select(next);
            requestAnimationFrame(() => document.getElementById(list + '-' + next)?.scrollIntoView?.({ block: 'nearest' }));
          }
          if (visible && e.key === 'Enter' && selected >= 0) {
            e.preventDefault();
            choose(selected);
          }
        }}
      />
      {error && <span id={id + '-error'} role="alert" className="error">{error}</span>}
      <ul id={list} role="listbox" aria-label="Matching occupations" hidden={!visible}>
        {visible && choices.map((o, i) => (
          <li
            role="option"
            id={list + '-' + i}
            key={o.title}
            aria-selected={selected === i}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(i)}
          >
            {o.title}
          </li>
        ))}
      </ul>
    </div>
  );
}
