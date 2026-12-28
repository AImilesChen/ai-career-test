import React, { useMemo, useState, useEffect, useRef } from 'react';
import { Paper, Icon, type SymbolName } from './Shared';
import { Engine } from './local';
import { type Draft, type Output, basic } from '@/lib/builder-model';
import { RESUME_TEMPLATE_OPTIONS as templates, isResumeTemplate } from '@/lib/resume-templates';
import { seed } from './example';
const paths: Record<string, string> = {
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  target: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 12h.1',
  checklist: 'M3 6l2 2 4-5m2 3h10M3 16l2 2 4-5m2 3h10',
  right2: 'm9 5 7 7-7 7',
  left2: 'm15 5-7 7 7 7',
  minus: 'M5 12h14',
  save: 'M4 4h13l3 3v13H4ZM8 4v6h8V4M8 20v-6h8v6',
  sliders: 'M4 7h6m4 0h6M4 17h10m4 0h2M14 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  bin: 'M4 6h16M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
  flag: 'M5 22V3q4-2 7 0t7 0v10q-4 2-7 0t-7 0',
  shield: 'M12 2l9 4v6q-1 7-9 10Q4 19 3 12V6ZM8 12l3 3 5-6',
  copy: 'M9 9h12v12H9zM15 5V3H3v12h2',
};

const StudioIcon = ({ n }: { n: string }) =>
  paths[n] ? (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden>
      <path d={paths[n]} />
    </svg>
  ) : (
    <Icon name={n as SymbolName} />
  );
export function Action({
  n,
  end,
  children,
  label,
  c = '',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { n?: string; end?: string; label?: string; c?: string }) {
  return (
    <button type="button" className={c + (!children ? ' icon' : '')} aria-label={label} title={label} {...rest}>
      {n && <StudioIcon n={n} />}
      {children}
      {end && <StudioIcon n={end} />}
    </button>
  );
}
export function Field({
  title,
  error,
  v,
  put,
  rows,
  placeholder = '',
  ...props
}: {
  title: string;
  error?: string;
  v?: string;
  put: (v: string) => void;
  rows?: number;
  placeholder?: string;
  maxLength?: number;
  list?: string;
  'data-key'?: string;
}) {
  const errorId = React.useId();
  const field = {
    'aria-invalid': !!error,
    'aria-describedby': error ? errorId : undefined,
    'aria-label': title,
    value: v || '',
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => put(e.target.value),
    placeholder,
    ...props,
  };
  return (
    <label>
      {title}
      {rows ? <textarea {...field} rows={rows} /> : <input {...field} />}
      {error && (
        <span className="error" role="alert" id={errorId}>
          {error}
        </span>
      )}
    </label>
  );
}
export function Setting<T extends string>({
  title,
  v,
  put,
  opts,
}: {
  title: string;
  v: string | number;
  put: (value: T) => void;
  opts: Partial<Record<T, string>>;
}) {
  return (
    <label>
      {title}
      <select value={v} onChange={(e) => put(e.target.value as T)}>
        {Object.entries(opts).map(([id, value]) => (
          <option key={id} value={id}>
            {String(value)}
          </option>
        ))}
      </select>
    </label>
  );
}
export const themes = [
  { key: 'application', name: 'Application' },
  { key: 'portfolio', name: 'Portfolio' },
  ...templates,
];
export const look = (d: Draft) => (d.layout === 'standard' ? d.theme : d.layout);
export function theme(d: Draft, k: string): Draft {
  if (isResumeTemplate(k)) return { ...d, layout: 'standard', theme: k };
  if (k !== 'application' && k !== 'portfolio') throw Error('Unknown template');
  return { ...d, layout: k, theme: 'classic' };
}
export function usePaper(
  d: Draft,
  engine: Engine,
  keepWhileTyping = false,
): { pages?: Output['pages']; error?: boolean } {
  const [res, set] = useState<{ draft: Draft; pages?: Output['pages']; error?: boolean }>();
  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      try {
        const out = await engine.run({ type: 'render', draft: d });
        if (active && 'pages' in out) set({ pages: out.pages, draft: d });
      } catch {
        if (active) set({ draft: d, error: true });
      }
    }, 110);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [d, engine]);
  return res && (res.draft === d || (keepWhileTyping && res.pages)) ? res : {};
}
export function Preview({
  zoom = 100,
  onZoom = () => {},
  doc,
  expand,
  mini = false,
}: {
  zoom?: number;
  onZoom?: (n: number) => void;
  doc: { pages?: Output['pages']; error?: boolean };
  expand?: () => void;
  mini?: boolean;
}) {
  return (
    <section className={'preview ' + (mini ? 'mini' : '')}>
      {!mini && (
        <div className="pvbar">
          <b>
            <i />
            Live preview
          </b>
          <span>
            {doc.pages?.length || 1} {(doc.pages?.length ?? 0) > 1 ? 'pages' : 'page'}
          </span>
          <div className="zoom">
            <Action n="minus" label="Zoom out" disabled={zoom <= 60} onClick={() => onZoom(zoom - 10)} />
            <Action onClick={() => onZoom(100)}>{zoom}%</Action>
            <Action n="plus" label="Zoom in" disabled={zoom >= 240} onClick={() => onZoom(zoom + 10)} />
          </div>
          {expand ? (
            <Action n="expand" label="Full preview" onClick={expand} />
          ) : (
            <Action c="quickZoom" onClick={() => onZoom(zoom >= 200 ? 100 : 200)}>
              {zoom >= 200 ? 'Fit page' : '2×'}
            </Action>
          )}
        </div>
      )}
      <div className="sheets">
        <div style={{ width: zoom + '%', margin: 'auto' }}>
          {doc.error ? (
            <p>Couldn’t render the document. Check its length and special characters.</p>
          ) : doc.pages ? (
            <Paper pages={doc.pages} />
          ) : (
            <p>Preparing preview…</p>
          )}
        </div>
      </div>
    </section>
  );
}

export function Modal({
  title,
  close,
  children,
  big,
  locked = false,
}: {
  locked?: boolean;
  title: string;
  close: () => void;
  children: React.ReactNode;
  big?: boolean;
}) {
  const target = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = target.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={big ? 'large' : ''}
      ref={target}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === target.current) close();
      }}
    >
      <div className="window">
        <div className="row between">
          <h2>{title}</h2>
          {!locked && <Action n="x" c="round" label="Close" onClick={close} />}
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Tile({
  item,
  engine,
  active,
  onClick,
}: {
  item: (typeof themes)[number];
  engine: Engine;
  active: boolean;
  onClick: () => void;
}) {
  const t = useMemo(() => theme(seed, item.key), [item.key]);
  const doc = usePaper(t, engine);
  return (
    <button className={'tile ' + (active ? 'sel' : '')} onClick={onClick}>
      <div className="thumb">{doc.pages && <Paper pages={[doc.pages[0]]} />}</div>
      <span>
        {item.name}
        {active ? (
          <StudioIcon n="check" />
        ) : isResumeTemplate(item.key) && !basic.includes(item.key) ? (
          <small>Premium</small>
        ) : null}
      </span>
    </button>
  );
}

export function Premium({
  d,
  k,
  back,
  pro,
  engine,
}: {
  d: Draft;
  k: string;
  back: () => void;
  pro: () => void;
  engine: Engine;
}) {
  const t = useMemo(() => theme(d, k), [d, k]),
    doc = usePaper(t, engine);
  return (
    <>
      <Preview doc={doc} mini />
      <div className="row between">
        <Action n="left" onClick={back}>
          Templates
        </Action>
        <Action c="primary" onClick={pro}>
          View plans
        </Action>
      </div>
    </>
  );
}
export { StudioIcon };
