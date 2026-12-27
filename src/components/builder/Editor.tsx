'use client';
import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { RESUME_TEMPLATE_IDS, RESUME_TEMPLATE_THEMES, type ResumeTemplate } from '@/lib/resume-templates';
import {
  basic,
  empty,
  position,
  plain,
  parseResume,
  readDraft,
  labels,
  optional,
  experience,
  type Draft,
  type Section,
  type Output,
  type Access,
  type Saved,
  type ResultData,
} from '@/lib/builder-model';
import { Icon, Paper, Sample, templateName, type SymbolName } from './Shared';
import { sampleText, sampleJob } from './sample';
import Link from 'next/link';
import { resumeApi } from '@/lib/resume-api';
import { Engine, takeFile, takeScan } from './local';
import { useSessionState } from '@/components/SessionProvider';
import './builder.css';

import { Fragment } from 'react';
import { History, Letter } from './BuilderPanels';
import type { ScanLink } from './local';
type Part = Section | 'personal';
const icons: Record<Part, SymbolName> = {
  personal: 'user',
  summary: 'doc',
  experience: 'case',
  education: 'school',
  skills: 'skills',
  projects: 'folder',
  certifications: 'doc',
  other: 'plus',
};
const titles = { ...labels, personal: 'Personal information' };
const url = '/api/v1/resume-builder';
const headings = {
  recheck: 'Recheck this resume?',
  import: 'Import your resume',
  paste: 'Paste resume text',
  review: 'Review your import',
  original: 'Imported text',
  replace: 'Replace this draft?',
  more: 'More options',
  rename: 'Rename resume',
  templates: 'Choose a template',
  add: 'Add a section',
  zoom: 'Resume preview',
  done: 'Your PDF is ready',
  job: 'Compare with a job',
  score: 'Your resume check',
  login: 'Sign in to continue',
  drafts: 'My resumes',
  delete: 'Delete saved resume?',
  paid: 'Unlock more tools',
  word: 'Word export',
  improve: 'Improve wording',
  confirm: 'Save this resume?',
  remove: 'Remove this item?',
  history: 'Version history',
  letter: 'Create a cover letter',
  coverAccess: 'Cover letters with Career Pro',
};
type Panel = keyof typeof headings;
type Cloud = Access & { editPool: 'subscription' | 'report' };
type Check = Extract<ResultData, { score: number }>;
type Props = { theme: ResumeTemplate; start: string; role?: string };
const human = (t: string) => ({ sql: 'SQL', 'power bi': 'Power BI', python: 'Python', excel: 'Excel' })[t] || t;
const textErrors: Record<string, string> = {
  REMOVE_CONTACT: 'Remove contact information or long number strings first.',
  NO_CHANGE: 'No safe improvement was available. No edit was used.',
  BUSY: 'Another edit is in progress or this request was already processed.',
  CONFLICT: 'Your saved copy changed or your storage is full. Check My resumes before saving again.',
  CHECK_ACCESS: 'Your access has changed. Refresh your plan details before continuing.',
  AUTH_REQUIRED: 'Sign in to access your saved resumes.',
  INVALID_INPUT: 'Check the length of your document and try again.',
};

async function request(body?: object, id?: string, history?: number | '') {
  const csrf = decodeURIComponent(
    document.cookie
      .split('; ')
      .find((c) => c.startsWith('__aict_csrf='))
      ?.slice('__aict_csrf='.length) || '',
  );
  const res = await fetch(
    url + (id ? '?id=' + encodeURIComponent(id) + (history !== undefined ? '&history=' + history : '') : ''),
    {
      cache: 'no-store',
      credentials: 'same-origin',
      ...(body
        ? {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Token': csrf,
              'Idempotency-Key': crypto.randomUUID(),
            },
            body: JSON.stringify(body),
          }
        : {}),
    },
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    throw Error(textErrors[payload?.error?.code] || 'Online tools are unavailable. Your local draft is still here.');
  }
  return res;
}
function download(file: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function Modal({
  panel,
  completed,
  close,
  busy,
  children,
}: {
  panel: Panel;
  completed?: boolean;
  close: () => void;
  busy: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      id="modal"
      ref={ref}
      aria-labelledby="modalTitle"
      className={
        ['templates', 'paste', 'review', 'zoom', 'job', 'drafts', 'history', 'letter'].includes(panel) ? 'large' : ''
      }
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="row split cap">
        <h2 id="modalTitle">{panel === 'recheck' && completed ? 'Recheck complete' : headings[panel]}</h2>
        <button onClick={close} disabled={busy} aria-label="Close" className="sq">
          <Icon name="x" />
        </button>
      </div>
      <div id="contents" aria-busy={busy}>
        {children}
      </div>
    </dialog>
  );
}
function Choice({
  icon,
  title,
  note,
  onClick,
}: {
  icon: SymbolName;
  title: string;
  note?: string;
  onClick: () => void;
}) {
  return (
    <button className="choice" onClick={onClick}>
      <Icon name={icon} />
      <span className="option">
        {title}
        {note && <small>{note}</small>}
      </span>
      <Icon name="right" />
    </button>
  );
}

function TemplateSample({ theme }: { theme: ResumeTemplate }) {
  const t = RESUME_TEMPLATE_THEMES[theme];
  const color = 'rgb(' + t.accent.map((v) => Math.round(255 * v)).join(',') + ')';
  return (
    <div
      className="miniPaper"
      style={{
        color,
        textAlign: t.headingAlign || 'left',
        borderTop: t.topBand ? t.topBand / 2 + 'px solid' : 'none',
        borderLeft: t.leftRail ? '3px solid' : 'none',
        borderRight: t.rightRail ? '3px solid' : 'none',
      }}
    >
      <strong>Maya Chen</strong>
      <br />
      Data Analyst
      <hr />
      <b>EXPERIENCE</b>
      <p>Alder Market · 2023 – Present</p>
      <p>Reduced reporting time by 25% using SQL.</p>
      <hr />
      <b>SKILLS</b>
      <p>SQL · Power BI · Excel</p>
    </div>
  );
}
export function Editor({ theme, start, role }: Props) {
  const { session, status, setSession } = useSessionState();
  const user = session?.user?.id;
  const [engine] = useState(() => new Engine());
  const [draft, setDraft] = useState<Draft>(() => ({
    ...(['sample', 'preview'].includes(start) ? parseResume(sampleText) : { ...empty(), role: role || '' }),
    theme: basic.includes(theme) ? theme : 'classic',
  }));
  const [recheck, setRecheck] = useState('');
  const [revision, setRevision] = useState('');
  const scanImport = useRef<ScanLink | undefined>(undefined);
  const [linked, setLinked] = useState<ScanLink>();
  const [delta, setDelta] = useState<{ before?: number; after?: number; reused?: boolean }>();
  const [history, setHistory] = useState<Saved>();
  const [audience, setAudience] = useState('');
  const [tipKey, setTipKey] = useState('');
  const [tip, setTip] = useState('');
  const [baseline, setBaseline] = useState<{ job: string; check: Check }>();
  const [mode, setMode] = useState<'word' | 'edits' | 'template'>('template');
  const [panel, setPanel] = useState<Panel | null>(
    start === 'import' ? 'import' : start === 'preview' ? 'zoom' : start === 'drafts' ? 'drafts' : null,
  );
  const [state, setState] = useState<{ draft: Draft; result: Output } | null>(null);
  const [cloud, setCloud] = useState<Cloud | null>(null);
  const [saved, setSaved] = useState<{ id: string; version: number; expires?: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [renderError, setRenderError] = useState('');
  const [open, setOpen] = useState<Part | null>('personal');
  const [extra, setExtra] = useState<Section[]>([]);
  const [mobilePreview, setMobilePreview] = useState(start === 'preview');
  const [columns, setColumns] = useState(false);
  const [raw, setRaw] = useState(''),
    [original, setOriginal] = useState('');
  const [title, setTitle] = useState('');
  const [job, setJob] = useState('');
  const [check, setCheck] = useState<Check | null>(null);
  const [suggestion, setSuggestion] = useState('');
  const [lineIndex, setLineIndex] = useState(0);
  const [target, setTarget] = useState(0);
  const [deletion, setDeletion] = useState<Saved | null>(null);
  const [premium, setPremium] = useState<ResumeTemplate | null>(null);
  const [notice, setNotice] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const next = useRef<null | (() => void)>(null);
  const [back, setBack] = useState<Draft[]>([]),
    [forward, setForward] = useState<Draft[]>([]);
  const loaded = useRef(false);
  const waiting = useRef(false);
  const bridge = useRef<BroadcastChannel | null>(null);
  const loginIntent = useRef<Panel>('confirm');
  const lock = useRef(false);
  const has = !!plain(draft).trim();
  const result = state?.draft === draft ? state.result : null;
  const canExport = basic.includes(draft.theme) || cloud?.premium;
  const show = (value: Panel | null) => {
    waiting.current = false;
    setError('');
    setPanel(value);
  };
  const close = () => {
    waiting.current = false;
    bridge.current?.close();
    scanImport.current = undefined;
    show(null);
  };
  const refresh = useCallback(async () => {
    const r = await request();
    const access: Cloud = await r.json();
    setCloud(access);
    return access;
  }, []);
  useEffect(() => {
    if (status === 'loading' || loaded.current) return;
    loaded.current = true;
    if (user)
      refresh()
        .then((access) => {
          if (!basic.includes(theme)) {
            if (access.premium) setDraft((d) => ({ ...d, theme }));
            else {
              setPremium(theme);
              setPanel('paid');
            }
          }
        })
        .catch(() => setNotice('Could not load your plan. Free editing is still available.'));
    else if (!basic.includes(theme))
      queueMicrotask(() => {
        setPremium(theme);
        setPanel('paid');
      });
  }, [user, status, theme, refresh]);
  useEffect(() => () => engine.stop(), [engine]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', leave);
    const guard = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (
        !link ||
        link.target === '_blank' ||
        link.hasAttribute('download') ||
        link.origin !== location.origin ||
        link.closest('.rb')
      )
        return;
      if (link.pathname === location.pathname && link.search === location.search) return;
      if (!window.confirm('Leave without saving your latest changes?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', guard, true);
    return () => {
      window.removeEventListener('beforeunload', leave);
      document.removeEventListener('click', guard, true);
    };
  }, [dirty]);
  useEffect(() => {
    if (!has) return;
    let active = true;
    const timeout = setTimeout(async () => {
      try {
        const output = await engine.run({ type: 'render', draft });
        if (active && 'pdf' in output) {
          setState({ draft, result: output });
          setRenderError('');
        }
      } catch {
        if (active)
          setRenderError(
            'Preview unavailable. Check unsupported characters or shorten the document to 24,000 characters and 12 pages.',
          );
      }
    }, 160);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [engine, draft, has]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(''), 4200);
    return () => clearTimeout(id);
  }, [notice]);

  function leaveDraft(e: { preventDefault: () => void }) {
    if (dirty && has && !window.confirm('Leave without saving your latest changes?')) e.preventDefault();
  }
  function change(patch: Partial<Draft>) {
    setBack([...back.slice(-49), draft]);
    setForward([]);
    setDraft({ ...draft, ...patch });
    setDirty(true);
    setRenderError('');
  }
  function undo(reverse = false) {
    const v = (reverse ? forward : back).at(-1);
    if (v) {
      setForward(reverse ? forward.slice(0, -1) : [...forward, draft]);
      setBack(reverse ? [...back, draft] : back.slice(0, -1));
      setDraft(v);
      setDirty(true);
      setRenderError('');
    }
    close();
  }
  function switchDraft(d: Draft, info: Saved | null, source = '') {
    const apply = () => {
      const nextDraft = !cloud?.premium && !basic.includes(d.theme) ? { ...d, theme: 'classic' as const } : d;
      setDraft(nextDraft);
      setOriginal(source);
      setDirty(!info);
      setSaved(info);
      setOpen(source && scanImport.current ? 'experience' : 'personal');
      setBack([]);
      setForward([]);
      const scan = source ? scanImport.current : undefined;
      setLinked(scan);
      setTip('');
      setTipKey('');
      setBaseline(undefined);
      setDelta(undefined);
      setRecheck(scan?.canRecheck ? scan.id : '');
      if (scan?.note) {
        const note = scan.note;
        const needle = note.quote.trim().replace(/^[•*–-]\s*/, '');
        const targets = [
          ...d.jobs.map((j, i) => ({ kind: 'experience' as Part, key: 'position-' + i, text: j.lines })),
          ...(['skills', 'education', 'projects', 'summary', 'certifications', 'other', 'contact'] as const).map(
            (k) => ({ kind: k === 'contact' ? ('personal' as Part) : k, key: k, text: d[k] }),
          ),
        ];
        const matches = targets.filter((t) => needle && t.text.includes(needle));
        const target = matches[0];
        if (matches.length === 1 && target.text.indexOf(needle) === target.text.lastIndexOf(needle)) {
          setOpen(target.kind);
          setTipKey(target.key);
          setTip(note.headline + ' · ' + (note.rewrite || note.question || note.reason));
          requestAnimationFrame(() => {
            const el = document.querySelector<HTMLTextAreaElement>('[data-key="' + target.key + '"]');
            if (!el) return;
            const offset = el.value.indexOf(needle);
            if (offset < 0) return;
            el.focus({ preventScroll: true });
            el.setSelectionRange(offset, offset + needle.length);
            el.scrollIntoView({ block: 'center' });
          });
        } else setTip('Find this line before editing: “' + note.quote + '”');
      }
      scanImport.current = undefined;
      setDelta(undefined);
      setRevision('');
      setExtra([]);
      setRenderError('');
      setMobilePreview(false);
      setJob('');
      setSuggestion('');
      setCheck(null);
      setRaw('');
      close();
      window.scrollTo(0, 0);
    };
    if (dirty && has) {
      next.current = apply;
      show('replace');
    } else apply();
  }
  async function task(run: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await run();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const importFile = useCallback(
    async (f: File) => {
      if (lock.current) return;
      setPanel('import');
      setError('');
      if (!/\.(pdf|docx)$/i.test(f.name) || f.size > 10485760) {
        setError('Choose a PDF or DOCX up to 10 MB.');
        return;
      }
      lock.current = true;
      setBusy(true);
      try {
        const r = await engine.run({ type: 'import', file: f });
        if (!('text' in r) || !r.text.trim() || r.text.length > 24000) throw Error();
        setColumns(!!r.reordered);
        setRaw(r.text);
        setPanel('review');
      } catch {
        setError('Could not read this file. Try a text PDF, DOCX, or paste up to 24,000 characters.');
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [engine],
  );
  useEffect(() => {
    const timer = setTimeout(() => {
      if (start === 'scan') {
        const scan = takeScan();
        setPanel('import');
        if (!scan) return setError('Open your saved review and choose Edit this resume, or import a file.');
        void task(async () => {
          const text = await resumeApi.getScanSource(scan.id, 'resume').catch(() => {
            throw Error('This review is no longer available. Choose a file to continue.');
          });
          scanImport.current = scan;
          setRaw(text);
          show('review');
        });
      } else if (start === 'import') {
        const f = takeFile();
        if (f) void importFile(f);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [importFile, start]);
  // Keep the live editor mounted throughout login and checkout. A message is
  // only a refresh prompt. Entitlements always come from authenticated GETs.
  const resumeAccess = useRef<() => Promise<boolean>>(async () => false);
  useEffect(() => {
    resumeAccess.current = async () => {
      if (lock.current || !waiting.current) return false;
      const source = bridge.current;
      const current = await api.getSession();
      if (!current.user?.id || !waiting.current || bridge.current !== source) return false;
      if (user && current.user.id !== user) {
        setCloud(null);
        setError('Your account changed. Sign back into the original account to continue.');
        return false;
      }
      const access: Cloud = await (await request()).json();
      if (!waiting.current || bridge.current !== source) return false;
      setSession(current);
      setCloud(access);
      const intent = panel === 'login' ? loginIntent.current : panel;
      let destination = intent;
      if (intent === 'coverAccess' && (access.pro || access.legacy)) destination = 'letter';
      if (intent === 'paid') {
        if (premium && access.premium) {
          change({ theme: premium });
          setPremium(null);
          destination = null;
        } else if (!premium && mode === 'word' && access.premium) destination = 'word';
        else if (!premium && mode === 'edits' && access.edits > 0) destination = 'improve';
      }
      if (destination === panel && (panel === 'paid' || panel === 'coverAccess' ||
        (panel === 'confirm' && access.limit !== null && access.list.length >= access.limit))) return false;
      waiting.current = false;
      show(destination);
      setNotice('Access updated. Your draft is still here.');
      return true;
    };
  });
  useEffect(() => {
    const onFocus = () => {
      if (waiting.current) void resumeAccess.current().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => {
      bridge.current?.close();
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  function openAccount(event: React.MouseEvent<HTMLAnchorElement>) {
    waiting.current = true;
    bridge.current?.close();
    const id = crypto.randomUUID();
    const landing = window.location.origin + '/workspace?builder=' + id;
    event.currentTarget.href = panel === 'login' ? api.googleAuthUrl(landing) :
      panel === 'paid' && cloud?.pro ? '/workspace?tab=membership' : '/pricing?from=resume&builder=' + id;
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('builder-' + id);
    bridge.current = channel;
    channel.onmessage = ({data}) => {
      if (data !== 'check' || bridge.current !== channel) return;
      void resumeAccess.current().then((ok) => {
        if (ok && channel === bridge.current) channel.postMessage('received');
      }).catch(() => {});
    };
  }
  function loginFor(intent: Panel) {
    loginIntent.current = intent;
    show('login');
  }
  function save() {
    loginIntent.current = 'confirm';
    if (!has) return setNotice('Add your details first.');
    show(user || cloud ? 'confirm' : 'login');
  }
  function sync() {
    task(async () => {
      const id = saved?.id || crypto.randomUUID();
      const r = await request({ id, action: 'save', version: saved?.version || 0, draft });
      setSaved(await r.json());
      setDirty(false);
      close();
      setNotice('Resume saved to My resumes.');
      void refresh().catch(() => setCloud(null));
    });
  }
  function load(s: Saved, copy = false) {
    task(async () => {
      const r = await (await request(undefined, s.id)).json();
      const d = readDraft(r.draft);
      if (copy) d.title = (d.title + ' copy').slice(0, 100);
      switchDraft(d, copy ? null : { ...s, version: r.version });
    });
  }
  function pdf() {
    if (!result) return;
    if (!canExport) return show('templates');
    const exportFile = () => {
      download(new Blob([new Uint8Array(result.pdf)], { type: 'application/pdf' }), draft.title + '.pdf');
      show('done');
    };
    if (basic.includes(draft.theme)) return exportFile();
    // Revalidate membership on export without uploading the resume.
    task(async () => {
      try {
        if (!(await refresh()).premium) {
          setPremium(draft.theme);
          return show('paid');
        }
        exportFile();
      } catch {
        setNotice('Could not verify your plan. Choose a free layout or try again.');
      }
    });
  }
  function tab(preview: boolean) {
    setMobilePreview(preview);
    if (window.innerWidth <= 850) window.scrollTo(0, 0);
  }
  function choose(k: ResumeTemplate) {
    if (!basic.includes(k) && !cloud?.premium) {
      setMode('template');
      setPremium(k);
      return show('paid');
    }
    change({ theme: k });
    close();
  }
  const parts: Part[] = [
    'personal',
    ...optional.filter((k) => k === 'summary' && (extra.includes(k) || draft.summary)),
    'experience',
    'education',
    'skills',
    ...optional.filter((k) => k !== 'summary' && (extra.includes(k) || draft[k as Exclude<Section, 'experience'>])),
  ];
  const hint = tip && (
    <div className="note advice">
      <p>{tip}</p>
      <button className="mini" onClick={() => setTip('')}>
        Dismiss
      </button>
    </div>
  );
  function field(key: Exclude<keyof Draft, 'theme' | 'jobs' | 'spacing'>, name: string, hint: string, rows = 0) {
    const props = {
      value: draft[key],
      placeholder: hint,
      maxLength: 12000,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change({ [key]: e.target.value }),
    };
    return (
      <>
        {tipKey === key && hint}
        <label className="field full">
          {name}
          {rows ? <textarea {...props} data-key={key} rows={rows} /> : <input {...props} />}
        </label>
      </>
    );
  }
  function confirmRemoval(remove: () => void) {
    next.current = () => {
      remove();
      close();
    };
    show('remove');
  }
  function fields(k: Part) {
    if (k === 'personal')
      return (
        <>
          {field('name', 'Full name', 'Your name')}
          {field('role', 'Target role', 'e.g. Data Analyst')}
          {field('contact', 'Contact details', 'Email, phone, city or portfolio', 2)}
        </>
      );
    if (k === 'experience')
      return (
        <>
          {draft.jobs.map((j, i) => (
            <div key={i} className="position full">
              <div className="row split full">
                <b>Position {i + 1}</b>
                {draft.jobs.length > 1 && (
                  <button
                    className="mini danger"
                    onClick={() => confirmRemoval(() => change({ jobs: draft.jobs.filter((_, n) => n !== i) }))}
                  >
                    Remove
                  </button>
                )}
              </div>
              {(['title', 'company', 'dates', 'lines'] as const).map((key, n) => {
                const props = {
                  value: j[key],
                  maxLength: 12000,
                  placeholder: ['Data Analyst', 'Alder Market', 'Jan 2023 – Present', 'Add one achievement per line'][
                    n
                  ],
                  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                    change({ jobs: draft.jobs.map((a, x) => (x === i ? { ...a, [key]: e.target.value } : a)) }),
                };
                return (
                  <Fragment key={key}>
                    {n === 3 && tipKey === 'position-' + i && hint}
                    <label className={'field ' + (n > 1 ? 'full' : '')}>
                      {['Job title', 'Company', 'Dates', 'Achievements'][n]}
                      {n === 3 ? <textarea {...props} data-key={'position-' + i} rows={5} /> : <input {...props} />}
                    </label>
                  </Fragment>
                );
              })}
              <div className="row split full">
                <button
                  className="mini"
                  disabled={!j.lines.trim()}
                  onClick={() => {
                    setMode('edits');
                    setAudience(draft.role.slice(0, 100));
                    setTarget(i);
                    const lines = j.lines.split('\n');
                    const quote = linked?.note?.quote.trim().replace(/^[•*–-]\s*/, '');
                    const match =
                      quote && tipKey === 'position-' + i ? lines.findIndex((line) => line.includes(quote)) : -1;
                    setLineIndex(quote && tipKey === 'position-' + i ? match : lines.findIndex((line) => line.trim()));
                    setSuggestion('');
                    setPremium(null);
                    show(cloud?.edits ? 'improve' : 'paid');
                  }}
                >
                  <Icon name="spark" />
                  Improve wording
                </button>
                {i > 0 && (
                  <button
                    className="mini"
                    onClick={() => {
                      const jobs = draft.jobs.slice();
                      jobs.splice(i - 1, 0, ...jobs.splice(i, 1));
                      change({ jobs });
                    }}
                  >
                    Move up ↑
                  </button>
                )}
              </div>
            </div>
          ))}
          <button
            className="link full"
            disabled={draft.jobs.length >= 50}
            onClick={() => change({ jobs: [...draft.jobs, position()] })}
          >
            <Icon name="plus" />
            Add position
          </button>
        </>
      );
    return (
      <>
        {field(
          k,
          k === 'education' ? 'Degree, school and dates' : titles[k],
          k === 'skills' ? 'SQL, Excel, Power BI' : 'Add details',
          3,
        )}
        {optional.includes(k) && (
          <button
            className="mini danger full"
            onClick={() =>
              confirmRemoval(() => {
                change({ [k]: '' });
                setExtra(extra.filter((t) => t !== k));
                setOpen(null);
              })
            }
          >
            Remove section
          </button>
        )}
      </>
    );
  }
  const dl = (
    <button className="btn dl" disabled={!result} onClick={pdf}>
      <Icon name="download" />
      Download PDF
    </button>
  );
  const saveButton = (
    <button className="tool" onClick={save}>
      <Icon name="cloud" />
      Save
    </button>
  );
  const paper = result ? (
    <Paper pages={result.pages} />
  ) : !has ? (
    <div className="ghost" aria-label="Example only">
      <Sample theme={draft.theme} />
    </div>
  ) : null;
  const openHistory = (s: Saved) => {
    setHistory(s);
    show('history');
  };
  const openLetter = () => show(cloud?.pro || cloud?.legacy ? 'letter' : 'coverAccess');
  const draftList = () => {
    loginIntent.current = 'drafts';
    show(user || cloud ? 'drafts' : 'login');
    if (user || cloud) void refresh().catch(() => setError('Please try again.'));
  };
  const paidWord = () => {
    setMode('word');
    setPremium(null);
    show(cloud?.premium ? 'word' : 'paid');
  };
  const checkAccess = (
    <button className="mini" onClick={async () => {
      waiting.current = true;
      if (!(await resumeAccess.current().catch(() => false)))
        setError('Access not confirmed yet. Check Membership before paying again.');
    }}>Refresh access</button>
  );
  const cancel = (
    <button className="btn white" onClick={close}>
      Keep editing
    </button>
  );
  function modal() {
    switch (panel) {
      case 'import':
        return (
          <>
            <p>Choose a text PDF or DOCX up to 10 MB. Files are read on this device.</p>
            <Choice
              title="Choose file"
              note="Or drop your file here"
              icon="upload"
              onClick={() => file.current?.click()}
            />
            <Choice
              title="Paste resume text"
              icon="doc"
              onClick={() => {
                setColumns(false);
                setRaw('');
                show('paste');
              }}
            />
            <Choice
              title="Try a sample"
              note="Maya Chen · Data Analyst"
              icon="user"
              onClick={() => switchDraft(parseResume(sampleText), null)}
            />
          </>
        );
      case 'paste':
      case 'review':
        return (
          <>
            <p>
              {panel === 'review'
                ? columns
                  ? 'Two columns detected. We grouped the text by column. Check the order and correct any misplaced lines.'
                  : 'Check the order of columns, job titles and dates before continuing. Keep a copy of the original.'
                : 'Paste up to 24,000 characters.'}
            </p>
            <textarea
              aria-label="Resume text"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder="Paste your resume here…"
            />
            <button
              className="btn"
              disabled={!raw.trim()}
              onClick={() => {
                if (raw.length > 24000) return setError('Please shorten the text to 24,000 characters.');
                if (panel === 'paste') return show('review');
                const d = parseResume(raw);
                d.theme = draft.theme;
                if (d.jobs.length > 50) return setError('Keep up to 50 positions.');
                switchDraft(d, null, raw);
              }}
            >
              {panel === 'paste' ? 'Review resume' : 'Continue to editor'}
              <Icon name="right" />
            </button>
          </>
        );
      case 'original':
        return (
          <>
            <div id="reviewText">{original}</div>
            {cancel}
          </>
        );
      case 'remove':
      case 'replace':
        return (
          <>
            <p>Check your changes before continuing. Your saved copies won’t be deleted.</p>
            <button
              className="btn"
              onClick={() => {
                const fn = next.current;
                next.current = null;
                fn?.();
              }}
            >
              {panel === 'remove' ? 'Remove' : 'Replace draft'}
            </button>
            {cancel}
          </>
        );
      case 'history':
        return (
          history && (
            <History
              id={history.id}
              request={request}
              restore={(d) => {
                if (saved?.id === history.id && saved.version !== history.version)
                  return setError('Your saved resume changed. Open the latest version before restoring.');
                switchDraft(d, history);
                const mark = () => {
                  setDirty(true);
                  setNotice('Previous version loaded. Save to keep this revision.');
                };
                if (dirty && has) {
                  const apply = next.current;
                  next.current = () => {
                    apply?.();
                    mark();
                  };
                } else mark();
              }}
            />
          )
        );
      case 'letter':
        return <Letter draft={draft} job={job} request={request} close={close} />;
      case 'coverAccess':
        return (
          <>
            <p>
              Use two or three achievements to draft a letter for a specific job. Career Pro includes cover letters for
              $19.99 a month. Renews until canceled.
            </p>
            <a className="btn" onClick={openAccount} href="/pricing?from=resume" target="_blank" rel="noopener noreferrer">
              View Career Pro <Icon name="up" />
            </a>
            {checkAccess}
            {!user && !cloud && (
              <button className="btn white" onClick={() => loginFor('coverAccess')}>
                Already paid? Sign in
              </button>
            )}
            {cancel}
          </>
        );
      case 'more':
        return (
          <>
            <Choice
              title="Rename"
              icon="pencil"
              onClick={() => {
                setTitle(draft.title);
                show('rename');
              }}
            />
            <Choice title="My resumes" icon="folder" onClick={draftList} />
            <Choice
              title="Create a copy"
              icon="plus"
              onClick={() => {
                setSaved(null);
                change({ title: (draft.title + ' copy').slice(0, 100) });
                close();
              }}
            />
            <Choice title="Export Word" icon="doc" onClick={paidWord} />
            <Choice title="Create a cover letter" icon="doc" onClick={openLetter} />
            {saved && (
              <Choice
                title="Version history"
                icon="undo"
                onClick={() => openHistory({ ...saved, title: draft.title, expires: saved.expires || '' })}
              />
            )}
            <Choice title="Compare with a job" icon="case" onClick={() => show('job')} />
            {forward.length > 0 && <Choice title="Redo" icon="undo" onClick={() => undo(true)} />}
            {original && <Choice title="Review imported text" icon="doc" onClick={() => show('original')} />}
            <Link onNavigate={leaveDraft} className="choice" href="/workspace/resumes?view=projects">
              Previous projects and saved versions <Icon name="up" />
            </Link>
          </>
        );
      case 'rename':
        return (
          <>
            <label className="field">
              Document name
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
            </label>
            <button
              className="btn"
              disabled={!title.trim()}
              onClick={() => {
                change({ title: title.trim() });
                close();
              }}
            >
              Rename
            </button>
          </>
        );
      case 'add':
        return (
          <>
            {optional
              .filter((k) => !parts.includes(k))
              .map((k) => (
                <Choice
                  key={k}
                  title={titles[k]}
                  icon={icons[k]}
                  onClick={() => {
                    setExtra([...extra, k]);
                    setOpen(k);
                    close();
                    requestAnimationFrame(() =>
                      document.getElementById('sec-' + k)?.scrollIntoView({ block: 'nearest' }),
                    );
                  }}
                />
              ))}
          </>
        );
      case 'templates':
        return (
          <>
            <div className="spacing" role="group" aria-label="Text size and spacing">
              {(['compact', 'standard', 'roomy'] as const).map((spacing) => (
                <button
                  key={spacing}
                  aria-pressed={draft.spacing === spacing}
                  onClick={() => {
                    if (spacing !== draft.spacing) change({ spacing });
                    close();
                  }}
                >
                  {spacing}
                </button>
              ))}
            </div>
            <div className="picks">
              {[...basic, ...RESUME_TEMPLATE_IDS.filter((k) => !basic.includes(k))].map((k) => (
                <button
                  className={'pick ' + (k === draft.theme ? 'active' : '')}
                  key={k}
                  aria-pressed={k === draft.theme}
                  onClick={() => choose(k)}
                >
                  <div className="pic">
                    <TemplateSample theme={k} />
                  </div>
                  {templateName(k)}
                  <small>{basic.includes(k) ? 'Free' : cloud?.premium ? 'Included' : 'Report & Pro'}</small>
                </button>
              ))}
            </div>
          </>
        );
      case 'zoom':
        return (
          <>
            <div className="pages">
              {paper}
              {renderError && <p className="error">{renderError}</p>}
            </div>
            <button className="btn" onClick={close}>
              Back to editor
            </button>
          </>
        );
      case 'recheck':
        return (
          <>
            {!revision && (
              <p>
                Upload a copy of this PDF to the ATS checker. Your original scan stays available. This uses the original
                job description, if any.
              </p>
            )}
            {delta && typeof delta.after === 'number' && typeof delta.before === 'number' && (
              <div className="note">
                <small>Structure score</small>
                <h3>
                  {delta.before} → {delta.after} / 100
                </h3>
                {delta.reused
                  ? 'This file matches a previous scan.'
                  : delta.before === delta.after
                    ? 'The structure score is unchanged. See the recheck for wording changes.'
                    : (delta.after > delta.before ? '+' : '') + (delta.after - delta.before) + ' points'}
              </div>
            )}
            {revision ? (
              <a
                className="btn"
                target="_blank"
                rel="noopener noreferrer"
                href={'/ats-resume-checker/scan/' + encodeURIComponent(revision)}
              >
                View recheck <Icon name="up" />
              </a>
            ) : (
              <button
                className="btn"
                disabled={!result}
                onClick={() =>
                  task(async () => {
                    if (!result || !recheck) return;
                    const file = new File([new Uint8Array(result.pdf)], 'Resume.pdf', { type: 'application/pdf' });
                    const scan = await resumeApi.createScan(file, '', crypto.randomUUID(), recheck).catch(() => {
                      throw Error('Could not recheck this file. Your original scan and local draft are unchanged.');
                    });
                    setDelta({
                      before: scan.recheck?.previous ?? linked?.score,
                      after: scan.diagnosticScore,
                      reused: scan.reused,
                    });
                    setRevision(scan.id);
                  })
                }
              >
                Upload and recheck for free
              </button>
            )}
            {cancel}
          </>
        );
      case 'done':
        return (
          <>
            <p>Check your downloads for the file. Compare your resume with a job description for free.</p>
            {recheck && (
              <button
                className="btn"
                onClick={() => {
                  setDelta(undefined);
                  setRevision('');
                  show('recheck');
                }}
              >
                Recheck against original scan
              </button>
            )}
            <button className={recheck ? 'btn white' : 'btn'} onClick={() => show('job')}>
              Compare with a job <Icon name="right" />
            </button>
            <button className="link" onClick={openLetter}>
              Create a cover letter <Icon name="right" />
            </button>
            {cancel}
          </>
        );
      case 'job':
        return (
          <>
            <p>Paste a job description. This comparison runs on your device.</p>
            {linked?.job && (
              <button
                className="mini"
                onClick={() =>
                  task(async () => {
                    const description = await resumeApi.getScanSource(linked.id, 'job');
                    setJob(description.slice(0, 12000));
                  })
                }
              >
                Use the job from my scan
              </button>
            )}
            <textarea
              id="job"
              aria-label="Job description"
              value={job}
              onChange={(e) => setJob(e.target.value)}
              placeholder="Paste the responsibilities and qualifications here…"
              maxLength={12000}
            />
            <button className="mini" onClick={() => setJob(sampleJob)}>
              Try a Data Analyst posting
            </button>
            {!result && <p>Add your resume first and check the preview.</p>}
            <button
              className="btn"
              disabled={!result || !job.trim()}
              onClick={() =>
                task(async () => {
                  if (!result) return;
                  const r = await engine.run({ type: 'check', pdf: result.pdf, job });
                  if ('score' in r) {
                    setBaseline((prev) => (prev?.job === job ? prev : { job, check: r }));
                    setCheck(r);
                    show('score');
                  }
                })
              }
            >
              Compare skills for free <Icon name="right" />
            </button>
          </>
        );
      case 'score':
        return (
          check && (
            <>
              <div className="note">
                <small>Structure score</small>
                <h2>{check.score}/100</h2>
              </div>
              <h3>
                {check.skills.length
                  ? check.skills.filter((t) => t.state === 'supported').length +
                    ' of ' +
                    check.skills.length +
                    ' required skills supported'
                  : 'No required skills identified'}
              </h3>
              {baseline && baseline.job === job && baseline.check !== check && (
                <div className="note">
                  <b>Since your first check</b>
                  <p>
                    Structure {baseline.check.score} → {check.score} · Supported skills{' '}
                    {baseline.check.skills.filter((t) => t.state === 'supported').length} →{' '}
                    {check.skills.filter((t) => t.state === 'supported').length}
                  </p>
                </div>
              )}
              {check.skills.map((s, i) => (
                <div key={i} className="row split note">
                  <b>{human(s.term)}</b>
                  {s.state === 'supported'
                    ? 'Supported'
                    : s.state === 'ambiguous'
                      ? 'Needs an example'
                      : 'Check your experience'}
                </div>
              ))}
              <p>This score describes structure, not hiring odds.</p>
              <button
                className="btn"
                onClick={() => {
                  tab(false);
                  setOpen('experience');
                  close();
                }}
              >
                Edit experience
              </button>
              <button className="btn white" onClick={() => show('job')}>
                Change job description
              </button>
            </>
          )
        );
      case 'login':
        return (
          <>
            <p>Sign in to save online or check your access. Keep this tab open so you can continue editing.</p>
            <a
              className="btn"
              onClick={openAccount} href={api.googleAuthUrl(
                typeof window === 'undefined' ? '/resume-builder' : window.location.origin + '/workspace/resumes/new',
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              Sign in with Google <Icon name="up" />
            </a>
            <button
              className="btn white"
              onClick={() =>
                void (async () => {
                  waiting.current = true;
                  if (!(await resumeAccess.current().catch(() => false))) setError('Sign in first, then try again.');
                })()
              }
            >
              I’ve signed in
            </button>
            {cancel}
          </>
        );
      case 'confirm':
        return (
          <>
            <p>Save this resume to your private account for 30 days. Saving changes restarts that period.</p>
            {cloud && cloud.limit !== null && (
              <p>
                {cloud.list.length} of {cloud.limit} saved.{' '}
                {!saved && cloud.list.length >= cloud.limit
                  ? 'Your storage is full. Manage your saved copies or keep working locally.'
                  : ''}
              </p>
            )}
            <button
              className="btn"
              disabled={!!cloud && cloud.limit !== null && !saved && cloud.list.length >= cloud.limit}
              onClick={sync}
            >
              Save to my account
            </button>
            {cloud && cloud.limit !== null && !saved && cloud.list.length >= cloud.limit && (
              <a className="link" onClick={openAccount} href="/pricing?from=resume" target="_blank" rel="noopener noreferrer">
                Compare storage options <Icon name="up" />
              </a>
            )}
            <button className="btn white" onClick={draftList}>
              Manage my resumes
            </button>
          </>
        );
      case 'drafts':
        return (
          <>
            <p>Saved online for 30 days after your last save.</p>
            {status === 'loading' || (user && !cloud) ? (
              <button className="btn white" onClick={draftList}>
                Refresh saved resumes
              </button>
            ) : !user && !cloud ? (
              <button className="btn" onClick={() => loginFor('drafts')}>
                Sign in
              </button>
            ) : cloud?.list.length === 0 ? (
              <p>No saved drafts yet.</p>
            ) : (
              cloud?.list.map((s) => (
                <div key={s.id}>
                  <Choice
                    icon="doc"
                    title={s.title}
                    note={'Available until ' + new Date(s.expires).toLocaleDateString()}
                    onClick={() => load(s)}
                  />
                  <div className="row split">
                    {s.version > 1 && (
                      <button className="mini" onClick={() => openHistory(s)}>
                        History
                      </button>
                    )}
                    <button className="mini" onClick={() => load(s, true)}>
                      Create a copy
                    </button>
                    <button
                      className="mini danger"
                      onClick={() => {
                        setDeletion(s);
                        show('delete');
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
            <button className="btn" onClick={() => switchDraft(empty(), null)}>
              Start a new resume
            </button>
            <Link onNavigate={leaveDraft} className="choice" href="/workspace/resumes?view=projects">
              View previous projects <Icon name="up" />
            </Link>
          </>
        );
      case 'delete':
        return (
          deletion && (
            <>
              <p>Delete “{deletion.title}” and its previous versions from your account? This cannot be undone.</p>
              <button
                className="btn"
                onClick={() =>
                  task(async () => {
                    await request({ ...deletion, action: 'delete' });
                    if (saved?.id === deletion.id) {
                      setSaved(null);
                      setDirty(true);
                    }
                    await refresh();
                    show('drafts');
                  })
                }
              >
                Delete saved copy
              </button>
              <button className="btn white" onClick={() => show('drafts')}>
                Cancel
              </button>
            </>
          )
        );
      case 'paid':
        return (
          <>
            {premium && (
              <div className="thumb paidPreview">
                <TemplateSample theme={premium} />
              </div>
            )}
            <p>
              {premium
                ? templateName(premium) + ' is included with the Full Career Report and Career Pro.'
                : cloud?.pro
                  ? 'Check your available edits in Membership.'
                  : mode === 'word'
                    ? 'Get editable Word files and 12 templates with the $9.99 Full Career Report or Career Pro.'
                    : cloud?.reports
                      ? 'Your report edits are used. Career Pro includes 20 shared AI edits per month.'
                      : 'The $9.99 Full Career Report includes 3 edits. Career Pro includes 20 shared edits per month.'}
            </p>
            <a
              className="btn"
              onClick={openAccount} href={cloud?.pro ? '/workspace?tab=membership' : '/pricing'}
              target="_blank"
              rel="noopener noreferrer"
            >
              {cloud?.pro ? 'Check membership' : 'Compare plans'}
              <Icon name="up" />
            </a>
            {checkAccess}
            {!user && !cloud && (
              <button className="btn white" onClick={() => loginFor('paid')}>
                Already paid? Sign in
              </button>
            )}
            {premium && (
              <button className="btn white" onClick={() => show('templates')}>
                Use a free template
              </button>
            )}
            {cancel}
          </>
        );
      case 'word':
        return (
          <>
            <p>Send this resume to generate an editable Word document. Spacing may differ from the PDF.</p>
            <button
              className="btn"
              disabled={!has}
              onClick={() =>
                task(async () => {
                  const r = await request({ action: 'word', draft });
                  download(await r.blob(), draft.title + '.docx');
                  close();
                })
              }
            >
              Download DOCX
            </button>
            {cancel}
          </>
        );
      case 'improve':
        return (
          <>
            <div className="note">
              <small>Your original</small>
              {suggestion
                ? draft.jobs[target]?.lines.split('\n')[lineIndex]
                : draft.jobs[target]?.lines.split('\n').map(
                    (line, i) =>
                      line.trim() && (
                        <label key={i} className="linepick">
                          <input type="radio" name="line" checked={i === lineIndex} onChange={() => setLineIndex(i)} />
                          {line}
                        </label>
                      ),
                  )}
            </div>
            {suggestion ? (
              <>
                <div className="note">
                  <small>Suggested edit</small>
                  {suggestion}
                </div>
                <button
                  className="btn"
                  onClick={() => {
                    change({
                      jobs: draft.jobs.map((j, i) =>
                        i === target
                          ? {
                              ...j,
                              lines: j.lines
                                .split('\n')
                                .map((line, index) => (index === lineIndex ? suggestion : line))
                                .join('\n'),
                            }
                          : j,
                      ),
                    });
                    close();
                  }}
                >
                  Use suggestion
                </button>
              </>
            ) : (
              <>
                <label className="field">
                  Target role (optional)
                  <input
                    value={audience}
                    maxLength={100}
                    onChange={(e) => setAudience(e.target.value)}
                    placeholder="e.g. Data Analyst"
                  />
                </label>
                <p>
                  Only the selected line and optional target role go to DeepSeek. Remove personal details. A successful
                  suggestion uses one {cloud?.editPool === 'report' ? 'one-time report' : 'monthly'} edit, even if you
                  keep your original.
                </p>
                {lineIndex < 0 && <p role="status">The original line changed. Choose a line above to improve.</p>}
                <button
                  className="btn"
                  disabled={lineIndex < 0}
                  onClick={() =>
                    task(async () => {
                      const r = await request({
                        action: 'edit',
                        role: audience,
                        text: draft.jobs[target].lines.split('\n')[lineIndex],
                        id: crypto.randomUUID(),
                        confirm: true,
                        pool: cloud?.editPool,
                      });
                      setSuggestion((await r.json()).suggestion);
                      void refresh().catch(() => setCloud(null));
                    })
                  }
                >
                  Use 1 of {cloud?.edits} edits
                </button>
              </>
            )}
            <button className="btn white" onClick={close}>
              Keep original
            </button>
          </>
        );
    }
  }
  return (
    <main
      id="main"
      className={'rb studio' + (mobilePreview ? ' preview' : '')}
      data-clarity-mask="true"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) void importFile(f);
      }}
    >
      <div className="docbar">
        <div className="wide row split">
          <div className="row titlegroup">
            <Link
              onNavigate={leaveDraft}
              href="/resume-builder"
              className="sq back"
              aria-label="Back to resume builder"
            >
              <Icon name="left" />
            </Link>
            <button
              className="docname"
              onClick={() => {
                setTitle(draft.title);
                show('rename');
              }}
            >
              <span>{draft.title}</span>
              <Icon name="pencil" />
            </button>
            <span id="saveStatus">{saved ? (dirty ? 'Unsaved changes' : 'Saved') : 'Local draft'}</span>
          </div>
          <div className="row actions">
            <button className="sq" disabled={!back.length} aria-label="Undo" onClick={() => undo()}>
              <Icon name="undo" />
            </button>
            <button className="tool" aria-label="Templates" onClick={() => show('templates')}>
              <Icon name="grid" />
              <span>Templates</span>
            </button>
            <span className="desk">{saveButton}</span>
            <button className="sq" aria-label="More options" onClick={() => show('more')}>
              <Icon name="more" />
            </button>
            <span className="desktopDl">{dl}</span>
          </div>
        </div>
      </div>
      <div className="tabs">
        <button aria-pressed={!mobilePreview} onClick={() => tab(false)}>
          Edit
        </button>
        <button aria-pressed={mobilePreview} onClick={() => tab(true)}>
          Preview
        </button>
      </div>
      <div className="wide layout">
        <section className="formpane">
          <div className="row split">
            <h1>Resume details</h1>
            <button className="link" onClick={() => show('import')}>
              <Icon name="upload" />
              Import
            </button>
          </div>
          {renderError && (
            <p className="error" role="alert">
              {renderError}
            </p>
          )}
          {!tipKey && hint}
          {parts.map((k) => {
            const desc =
              k === 'personal'
                ? [draft.name, draft.role].filter(Boolean).join(' · ')
                : k === 'experience'
                  ? experience(draft).split('\n')[0]
                  : draft[k];
            return (
              <div key={k} id={'sec-' + k} className={'section ' + (open === k ? 'active' : '')}>
                <button className="secbtn" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
                  <Icon name={icons[k]} />
                  <div>
                    <b>{titles[k]}</b>
                    {open !== k && desc && <span>{desc}</span>}
                  </div>
                  <Icon name="down" />
                </button>
                {open === k && <div className="fields">{fields(k)}</div>}
              </div>
            );
          })}
          {parts.length < 8 && (
            <button className="add" onClick={() => show('add')}>
              <Icon name="plus" />
              Add section
            </button>
          )}
          {recheck && (
            <button
              className="link"
              disabled={!result}
              onClick={() => {
                setDelta(undefined);
                setRevision('');
                show('recheck');
              }}
            >
              Recheck against original scan <Icon name="right" />
            </button>
          )}
          <div className="bottomcheck">
            <b>Have a job in mind?</b>
            <button className="link" onClick={() => show('job')}>
              Compare with a job <Icon name="right" />
            </button>
          </div>
          <button className="link" onClick={draftList}>
            My resumes
          </button>
        </section>
        <section className="viewer">
          <div className="row split">
            <button onClick={() => show('templates')}>
              <Icon name="grid" />
              {templateName(draft.theme)}
              <Icon name="down" />
            </button>
            <div className="row">
              <span id="count">
                {result
                  ? result.pages.length + (result.pages.length > 1 ? ' pages' : ' page')
                  : has
                    ? 'Updating…'
                    : 'Example'}
              </span>
              <button className="sq" aria-label="Expand preview" onClick={() => show('zoom')}>
                <Icon name="expand" />
              </button>
            </div>
          </div>
          <div id="pages">{paper}</div>
          {renderError && <p className="error">{renderError}</p>}
        </section>
      </div>
      <div className="mbottom">
        {saveButton}
        {dl}
      </div>
      <input
        type="file"
        hidden
        accept=".pdf,.docx"
        ref={file}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void importFile(f);
        }}
      />
      {panel && (
        <Modal completed={!!revision} panel={panel} key={panel} close={close} busy={busy}>
          <div className="modalbody" inert={busy}>
            {modal()}
          </div>
          {busy && <p role="status">Working…</p>}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </Modal>
      )}
      {notice && (
        <div id="toast" role="status">
          {notice}
        </div>
      )}
    </main>
  );
}
