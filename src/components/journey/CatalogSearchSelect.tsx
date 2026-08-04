'use client';

import { useId, useMemo, useState } from 'react';

export type CatalogFilterOption = {
  value: string;
  label: string;
};

type Props = {
  label: string;
  name: string;
  defaultValue?: string;
  options: readonly CatalogFilterOption[];
};

export function CatalogSearchSelect({ label, name, defaultValue = '', options }: Props) {
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;
  const initial = options.find((option) => option.value === defaultValue) || null;
  const [selectedValue, setSelectedValue] = useState(initial?.value || '');
  const [query, setQuery] = useState(initial?.label || '');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const visibleOptions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized || selectedValue) return options;
    return options.filter((option) => option.label.toLowerCase().includes(normalized));
  }, [options, query, selectedValue]);

  const choose = (option: CatalogFilterOption) => {
    setSelectedValue(option.value);
    setQuery(option.label);
    setOpen(false);
    setActiveIndex(0);
  };

  return <div className="journey-filter-field journey-combobox">
    <label htmlFor={inputId}>{label}</label>
    <input
      id={inputId}
      role="combobox"
      aria-autocomplete="list"
      aria-controls={listboxId}
      aria-expanded={open}
      aria-activedescendant={open && visibleOptions[activeIndex] ? `${listboxId}-${activeIndex}` : undefined}
      autoComplete="off"
      value={query}
      placeholder={`Choose ${label.toLowerCase()}`}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onChange={(event) => {
        setQuery(event.target.value);
        setSelectedValue('');
        setOpen(true);
        setActiveIndex(0);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setOpen(false);
          return;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setOpen(true);
          setActiveIndex((index) => Math.min(index + 1, Math.max(visibleOptions.length - 1, 0)));
          return;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setActiveIndex((index) => Math.max(index - 1, 0));
          return;
        }
        if (event.key === 'Enter' && open && visibleOptions[activeIndex]) {
          event.preventDefault();
          choose(visibleOptions[activeIndex]);
        }
      }}
    />
    <input type="hidden" name={name} value={selectedValue} />
    <div id={listboxId} className="journey-combobox-options" role="listbox" hidden={!open}>
      {visibleOptions.map((option, index) => <button
        id={`${listboxId}-${index}`}
        className="journey-combobox-option"
        type="button"
        role="option"
        aria-selected={option.value === selectedValue}
        key={option.value}
        onPointerDown={(event) => {
          event.preventDefault();
          choose(option);
        }}
        onClick={() => choose(option)}
      >{option.label}</button>)}
      {!visibleOptions.length && <p className="journey-combobox-empty" role="status">No matching options</p>}
    </div>
  </div>;
}
