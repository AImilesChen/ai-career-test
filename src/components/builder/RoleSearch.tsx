import { useMemo, useState } from 'react';
import catalog from '@/lib/occupation-index.json';
import { searchRoles } from '@/lib/builder-interview';

export function RoleSearch({ value, change }: { value: string; change: (title: string, code?: string) => void }) {
  const [open, show] = useState(false),
    [selected, select] = useState(-1);
  const choices = useMemo(
    () => searchRoles(catalog, value).filter((o) => o.title.toLowerCase() !== value.trim().toLowerCase()),
    [value],
  );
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
      <label htmlFor="targetRole">Target role</label>
      <input
        id="targetRole"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="occupations"
        autoComplete="off"
        aria-expanded={visible}
        aria-activedescendant={visible && selected >= 0 ? 'choice-' + selected : undefined}
        value={value}
        maxLength={100}
        placeholder="Search or enter your own title"
        onChange={(e) => {
          change(e.target.value);
          show(true);
          select(-1);
        }}
        onBlur={() => show(false)}
        onFocus={() => show(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            show(false);
            select(-1);
          }
          if (choices.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            show(true);
            select(
              e.key === 'ArrowDown'
                ? (selected + 1) % choices.length
                : selected <= 0
                  ? choices.length - 1
                  : selected - 1,
            );
          }
          if (visible && e.key === 'Enter' && selected >= 0) {
            e.preventDefault();
            choose(selected);
          }
        }}
      />
      <ul id="occupations" role="listbox" aria-label="Matching occupations" hidden={!visible}>
        {choices.map((o, i) => (
          <li
            role="option"
            id={'choice-' + i}
            key={o.code}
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
