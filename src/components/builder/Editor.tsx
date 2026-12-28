'use client';
import { WritingFeedback } from '@/lib/builder-generation';
import { skillLabel } from '@/lib/skill-label';
import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { RESUME_TEMPLATE_IDS, RESUME_TEMPLATE_THEMES, type ResumeTemplate } from '@/lib/resume-templates';
import {
  basic,
  empty,
  plain,
  readDraft,
  type Draft,
  type Section,
  type Output,
  type Access,
  type Saved,
  type ResultData,
} from '@/lib/builder-model';
import { Icon, Paper, Sample, templateName, type SymbolName } from './Shared';
import { sampleJob } from './sample';
import { seed } from './example';
import { Setup } from './Setup';
import { DraftExit } from './DraftExit';
import { Studio, type Progress } from './Studio';
import { StartPanel } from './StartPanel';
import { generate, type Generated, localCopies, saveCopy, type Copy } from '@/lib/builder-studio';
import Link from 'next/link';
import { resumeApi } from '@/lib/resume-api';
import { Engine, takeFile, takeScan } from './local';
import { useSessionState } from '@/components/SessionProvider';
import './builder.css';

import type { Writer } from '@/lib/builder-generation';
import { Guide } from './Guide';
import { History, Letter } from './BuilderPanels';
import type { ScanLink } from './local';
type Part = Section | 'personal';
const url = '/api/v1/resume-builder';
const headings = {
  library: 'My resumes',
  store: 'Save resume',
  forget: 'Delete local copy?',
  recheck: 'Recheck this resume?',
  import: 'Import your resume',
  versions: 'Resume versions',
  target: 'Tailor to a job',
  paste: 'Paste resume text',
  review: 'Improve your resume',
  tailor: 'Tailor your resume',
  create: 'Create your resume',
  original: 'Imported text',
  replace: 'Replace this draft?',
  more: 'More options',
  rename: 'Rename resume',
  templates: 'Choose a template',
  add: 'Add a section',
  zoom: 'Resume preview',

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
type Cloud = Access & { account: string; editPool: 'subscription' | 'report' };
type Check = Extract<ResultData, { score: number }>;
type Props = {
  layout?: Draft['layout'];
  theme: ResumeTemplate;
  start: string;
  role?: string;
  forLetter?: boolean;
  posting?: string;
  truncated?: boolean;
};
const textErrors: Record<string, string> = {
  REMOVE_CONTACT: 'Remove contact information or long number strings first.',
  TOO_SIMILAR: 'The rewrite was too close to your draft. No edit used.',
  PROFILE_INCOMPLETE: 'The summary still needs a clearer example. No edit used.',
  ROLE_EVIDENCE: 'We couldn’t connect your experience to this role yet. No edit used.',
  WRITER_UNAVAILABLE: 'Writing was interrupted. No edit used. Try again in a moment.',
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
    const code = payload?.error?.code;
    const message = textErrors[code] || 'Online tools are unavailable. Your local draft is still here.';
    if (['TOO_SIMILAR','NO_CHANGE','PROFILE_INCOMPLETE','ROLE_EVIDENCE','WRITER_UNAVAILABLE'].includes(code))
      throw new WritingFeedback(message, code, payload.preview);
    throw Error(message);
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
  function dismiss() {
    if (busy || ref.current?.querySelector('.guideflow[aria-busy="true"]')) return;
    if (
      ref.current?.querySelector('.guideflow[data-changed="true"]') &&
      !window.confirm('Discard your unsaved answers?')
    )
      return;
    close();
  }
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
        [
          'templates',
          'paste',
          'review',
          'tailor',
          'create',
          'zoom',
          'job',
          'drafts',
          'history',
          'letter',
        ].includes(panel)
          ? 'large'
          : ''
      }
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <div className="row split cap">
        <h2 id="modalTitle">{panel === 'recheck' && completed ? 'Recheck complete' : headings[panel]}</h2>
        <button onClick={dismiss} disabled={busy} aria-label="Close" className="sq">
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
        <span>{title}</span>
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
      <strong>Nora Bennett</strong>
      <br />
      Product Designer
      <hr />
      <b>EXPERIENCE</b>
      <p>Harbor Studio · 2022 – Present</p>
      <p>Designed a checkout flow in Figma.</p>
      <hr />
      <b>SKILLS</b>
      <p>Figma · HTML · CSS</p>
    </div>
  );
}
export function SavedTargetEditor({ targetId, ...props }: Props & { targetId: string }) {
  const { session, status } = useSessionState();
  const user = session?.user?.id;
  const [record, setRecord] = useState<{
    account: string;
    role: string;
    posting: string;
    truncated: boolean;
  } | null>();
  const [manual, setManual] = useState(false);
  useEffect(() => {
    if (!user || manual) return;
    const cancel = new AbortController();
    fetch(url + '?target=' + encodeURIComponent(targetId), {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: cancel.signal,
    })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancel.signal.aborted) setRecord(data?.account === user ? data : null);
      })
      .catch(() => {
        if (!cancel.signal.aborted) setRecord(null);
      });
    return () => cancel.abort();
  }, [user, targetId, manual]);
  if (manual) return <Editor {...props} start="target" />;
  if (user && record?.account === user)
    return (
      <Editor {...props} start="target" role={record.role} posting={record.posting} truncated={record.truncated} />
    );
  const loading = status === 'loading' || (user && record === undefined);
  return (
    <main id="main" data-clarity-mask="true" className="rb">
      <section className="wrap guide">
        <h1>Tailor your resume</h1>
        {loading ? (
          <p role="status">Opening your saved role…</p>
        ) : (
          <>
            <p>
              {user
                ? 'This saved role is unavailable. You can still paste a job description.'
                : 'Sign in to open your saved role, or paste a job description.'}
            </p>
            {!user && (
              <a
                className="btn"
                href={
                  '/v1/auth/google/start?return_to=' +
                  encodeURIComponent(
                    '/workspace/resumes/new?target=' +
                      encodeURIComponent(targetId) +
                      (props.forLetter ? '&returnTo=%2Fworkspace%2Fcover-letters%2Fnew' : ''),
                  )
                }
              >
                Sign in
              </a>
            )}
            <button className="btn white" onClick={() => setManual(true)}>
              Paste a job description
            </button>
          </>
        )}
      </section>
    </main>
  );
}
export function Editor({ theme, start, role, layout = 'application', forLetter, posting, truncated }: Props) {
  const { session, status, setSession } = useSessionState();
  const user = session?.user?.id;
  const [engine] = useState(() => new Engine());
  const [example] = useState(() =>
    ['sample', 'preview'].includes(start)
      ? generate({ ...seed, layout, theme: basic.includes(theme) ? theme : 'classic' }, seed.role, '', 'expert')
      : undefined,
  );
  const [draft, setDraft] = useState<Draft>(
    () => example?.d || { ...empty(basic.includes(theme) ? theme : 'classic'), layout },
  );
  const [report, setReport] = useState<Generated | undefined>(example);
  const [records] = useState(() => new WeakMap<Draft, Progress>());
  const [epoch, bump] = useState(0);
  const [home, setHome] = useState(!example);
  const [copies, setCopies] = useState<Copy[]>([]);
  const [local, setLocal] = useState<string>();
  const [forget, setForget] = useState<Copy>();
  const [error, setError] = useState('');
  const storageKey = 'aict.builder.device.v1.' + (user || 'guest');
  function library() {
    try {
      setCopies(localCopies(localStorage.getItem(storageKey)));
      show('library');
    } catch {
      show('library');
      setCopies([]);
      setError('Unable to read local drafts in this browser.');
    }
  }
  function resetStudio(data?: Generated) {
    setReport(data);
    bump((n) => n + 1);
    setLocal(undefined);
    setHome(false);
  }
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
    start === 'target'
      ? 'target'
      : start === 'demo' || start === 'paste'
        ? 'review'
        : start === 'import'
          ? 'import'
          : start === 'drafts'
            ? 'library'
            : start === 'create' || (!start && basic.includes(theme))
              ? 'create'
              : null,
  );
  useEffect(() => {
    if (start !== 'drafts' || status === 'loading') return;
    const t = setTimeout(() => {
      try {
        setCopies(localCopies(localStorage.getItem(storageKey)));
      } catch {
        setError('Unable to read local drafts.');
      }
    }, 0);
    return () => clearTimeout(t);
  }, [start, status, storageKey]);
  const [state, setState] = useState<{ draft: Draft; result: Output } | null>(null);
  const [cloud, setCloud] = useState<Cloud | null>(null);
  const [saved, setSaved] = useState<{ id: string; version: number; expires?: string } | null>(null);
  const [cleanDraft, setCleanDraft] = useState<Draft | undefined>(draft);
  const [pendingAnswers, setPendingAnswers] = useState(false);
  const dirty = draft !== cleanDraft && (!cleanDraft || JSON.stringify(draft) !== JSON.stringify(cleanDraft));
  const [busy, setBusy] = useState(false);

  const [renderError, setRenderError] = useState('');
  const [columns, setColumns] = useState(false);
  const [raw, setRaw] = useState(''),
    [original, setOriginal] = useState('');
  const [title, setTitle] = useState('');
  // Comparing another posting must not relabel the version we are about to archive.
  const [versionJob, setVersionJob] = useState('');
  const [comparison, setJob] = useState<string>();
  const job = comparison ?? versionJob;
  function bindPosting(posting: string) {
    setVersionJob(posting);
    setJob(undefined);
  }
  const [savedInput, setSavedInput] = useState<Draft | undefined>(start === 'demo' ? seed : undefined);
  const [incoming, setIncoming] = useState(posting || '');
  const [master, setMaster] = useState<Draft>();
  const [versions, setVersions] = useState<{ draft: Draft; job: string }[]>([]);
  const [useMaster, setUseMaster] = useState(false);
  const snapshot = () => [
    { draft, job: versionJob },
    ...versions.filter((v) => v.job !== versionJob || JSON.stringify(v.draft) !== JSON.stringify(draft)),
  ];
  function openLocal(d: Draft, posting: string) {
    resetStudio();
    setDraft(!basic.includes(d.theme) && !cloud?.premium ? { ...d, theme: 'classic' } : d);
    bindPosting(posting);
    setSaved(null);
    setBack([]);
    setForward([]);
    setCheck(null);
    setBaseline(undefined);

    setCleanDraft(undefined);
    setRenderError('');
    setSuggestion('');
    setRecheck('');
    setLinked(undefined);
    setTip('');
    setTipKey('');
    setDelta(undefined);
    setRevision('');

    close();
    window.scrollTo(0, 0);
  }
  const [check, setCheck] = useState<Check | null>(null);
  const [suggestion, setSuggestion] = useState('');
  const [lineIndex, setLineIndex] = useState(0);
  const [target, setTarget] = useState(0);
  const [editSource, setEditSource] = useState<'summary' | 'projects' | 'experience'>('experience');
  const editLines = (editSource === 'experience' ? draft.jobs[target]?.lines || '' : draft[editSource]).split(
    '\n',
  );
  const [deletion, setDeletion] = useState<Saved | null>(null);
  const [premium, setPremium] = useState<ResumeTemplate | null>(null);
  const [notice, setNotice] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const next = useRef<null | (() => void)>(null);
  const [back, setBack] = useState<Draft[]>([]),
    [forward, setForward] = useState<Draft[]>([]);
  const loaded = useRef(false);
  const waiting = useRef(false);
  const awaitingPlan = useRef(false);
  const bridge = useRef<BroadcastChannel | null>(null);
  const loginIntent = useRef<Panel>('confirm');
  const lock = useRef(false);
  const has = !!plain(draft).trim();
  const result = state?.draft === draft ? state.result : null;
  const canExport = basic.includes(draft.theme) || cloud?.premium;
  const show = (value: Panel | null) => {
    if (value === 'import' || value === 'target' || value === 'create' || value === 'review') {
      setIncoming('');
      setSavedInput(undefined);
    }
    if (value === 'tailor') setUseMaster(!!master && !!job.trim() && panel !== 'score');
    if (value === 'import' || value === 'review') {
      setRaw('');
      setColumns(false);
      scanImport.current = undefined;
    }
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
    if (!user || access.account !== user) {
      setCloud(null);
      throw Error('Check your signed-in account.');
    }
    setCloud(access);
    return access;
  }, [user]);
  useEffect(() => {
    if (status === 'loading' || loaded.current) return;
    loaded.current = true;
    if (user)
      refresh()
        .then((access) => {
          if (!basic.includes(theme) && !start) {
            if (access.premium) {
              setDraft((d) => ({ ...d, theme }));
              setPanel('create');
            } else {
              setPremium(theme);
              setPanel('paid');
            }
          }
        })
        .catch(() => {
          if (!basic.includes(theme) && !start) setPanel('create');
          setNotice('Could not load your plan. Free editing is still available.');
        });
    else if (!basic.includes(theme) && !start)
      queueMicrotask(() => {
        setPremium(theme);
        setPanel('paid');
      });
  }, [user, status, theme, refresh, start]);
  useEffect(() => () => engine.stop(), [engine]);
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

  function change(patch: Partial<Draft>, whole = false) {
    setBack([...back.slice(-49), draft]);
    setForward([]);
    const updated = whole ? (patch as Draft) : { ...draft, ...patch };
    if (!whole) {
      if (patch.jobs || patch.summary !== undefined || patch.projects !== undefined) setReport(undefined);
      else {
        const progress = records.get(draft);
        if (progress) records.set(updated, progress);
      }
    }
    setDraft(updated);
    setRenderError('');
  }
  function undo(reverse = false) {
    const v = (reverse ? forward : back).at(-1);
    if (v) {
      setForward(reverse ? forward.slice(0, -1) : [...forward, draft]);
      setBack(reverse ? [...back, draft] : back.slice(0, -1));
      setDraft(v);
      setRenderError('');
    }
    close();
  }
  function switchDraft(
    d: Draft,
    info: Saved | null,
    source = '',
    guide?: { base: Draft; job: string; created: boolean; report?: Generated },
    copy?: Copy,
  ) {
    const apply = () => {
      const nextDraft = !cloud?.premium && !basic.includes(d.theme) ? { ...d, theme: 'classic' as const } : d;
      resetStudio(guide?.report);
      if (copy) setLocal(copy.id);
      setDraft(nextDraft);
      setOriginal(source);
      setMaster(guide?.base);
      setSavedInput(undefined);
      setVersions([]);
      setIncoming('');

      setCleanDraft(info || copy ? nextDraft : undefined);
      setSaved(info);

      setBack(
        guide &&
          !guide.report &&
          (basic.includes(guide.base.theme) || cloud?.premium) &&
          plain(guide.base) !== plain(d)
          ? [guide.base]
          : [],
      );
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

      setRenderError('');

      bindPosting(copy?.job || guide?.job || '');
      setSuggestion('');
      setCheck(null);
      setRaw('');
      close();
      window.scrollTo(0, 0);
    };
    if ((dirty || versions.length) && has && guide) {
      if (
        window.confirm(
          'Replace this workspace and its local versions? Download a backup first to keep unsaved copies.',
        )
      )
        apply();
    } else if ((dirty || versions.length) && has) {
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
  const importFile = async (f: File) => {
    if (lock.current) return;
    scanImport.current = undefined;
    setPanel('import');
    setSavedInput(undefined);
    setError('');
    if (/\.json$/i.test(f.name) && f.size <= 5242880) {
      try {
        const bundle = JSON.parse(await f.text());
        if (bundle.format !== 'career-versions-1' || !Array.isArray(bundle.versions) || !bundle.versions.length)
          throw Error();
        const library = bundle.versions.map((v: { draft: Draft; job: string }) => {
          if (typeof v.job !== 'string' || v.job.length > 12000) throw Error();
          return { draft: readDraft(v.draft), job: v.job };
        });
        const base = readDraft(bundle.master);
        if (
          has &&
          (dirty || versions.length) &&
          !window.confirm('Replace your current workspace with these versions?')
        )
          return;
        setMaster(base);
        setOriginal(plain(base));
        setVersions(library.slice(1));
        setIncoming('');
        openLocal(library[0].draft, library[0].job);
      } catch {
        setError('Choose a valid resume versions backup.');
      }
      return;
    }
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
  };
  const fileHandler = useRef(importFile);
  useEffect(() => {
    fileHandler.current = importFile;
  });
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
          if (scan.job) {
            const description = await resumeApi.getScanSource(scan.id, 'job').catch(() => '');
            setIncoming(description.slice(0, 12000));
            if (!description) setError('The job description was unavailable. Paste it to tailor your copy.');
          }
          scanImport.current = scan;
          setRaw(text);
          setPanel('review');
        });
      } else if (start === 'import') {
        const f = takeFile();
        if (f) void fileHandler.current(f);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [start]);
  // Keep the live editor mounted throughout login and checkout. A message is
  // only a refresh prompt. Entitlements always come from authenticated GETs.
  const resumeAccess = useRef<() => Promise<boolean>>(async () => false);
  useEffect(() => {
    resumeAccess.current = async () => {
      if (lock.current || !waiting.current) return false;
      const source = bridge.current;
      const current = await api.getSession();
      if (!waiting.current || bridge.current !== source) return false;
      if (!current.user?.id) {
        setCloud(null);
        return false;
      }
      if (user && current.user.id !== user) {
        setCloud(null);
        setError('Your account changed. Sign back into the original account to continue.');
        return false;
      }
      const access: Cloud = await (await request()).json();
      if (!waiting.current || bridge.current !== source || access.account !== current.user.id) return false;
      setSession(current);
      setCloud(access);
      const intent = panel === 'login' ? loginIntent.current : panel;
      let destination = intent;
      if (!intent && awaitingPlan.current && !access.edits && !access.pro) return false;
      if (intent === 'coverAccess' && (access.pro || access.legacy)) destination = 'letter';
      if (intent === 'paid') {
        if (premium && access.premium) {
          if (home && !has) setDraft((d) => ({ ...d, theme: premium, layout: 'standard' }));
          else change({ theme: premium, layout: 'standard' });
          setPremium(null);
          destination = home && !has ? 'create' : null;
        } else if (!premium && mode === 'word' && access.premium) destination = 'word';
        else if (!premium && mode === 'edits' && access.edits > 0) destination = 'improve';
      }
      if (
        destination === panel &&
        (panel === 'paid' ||
          panel === 'coverAccess' ||
          (panel === 'confirm' && access.limit !== null && access.list.length >= access.limit))
      )
        return false;
      waiting.current = false;
      show(destination);
      if (intent) setNotice('Access updated. Your draft is still here.');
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
  function openAccount(event: React.MouseEvent<HTMLAnchorElement>, intent?: 'login' | 'membership' | 'plans') {
    waiting.current = true;
    awaitingPlan.current = intent === 'plans';
    bridge.current?.close();
    const id = crypto.randomUUID();
    const landing = window.location.origin + '/workspace?builder=' + id;
    event.currentTarget.href =
      intent === 'login' || panel === 'login'
        ? api.googleAuthUrl(landing)
        : intent === 'membership' || (panel === 'paid' && cloud?.pro)
          ? '/workspace?tab=membership'
          : '/pricing?from=resume&builder=' + id;
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('builder-' + id);
    bridge.current = channel;
    channel.onmessage = ({ data }) => {
      if (data !== 'check' || bridge.current !== channel) return;
      void resumeAccess
        .current()
        .then((ok) => {
          if (ok && channel === bridge.current) channel.postMessage('received');
        })
        .catch(() => {});
    };
  }
  function loginFor(intent: Panel) {
    loginIntent.current = intent;
    show('login');
  }
  function saveLocal() {
    const id = local || crypto.randomUUID();
    saveCopy(storageKey, { id, draft, job: versionJob });
    setLocal(id);
    setCleanDraft(draft);
  }
  function save() {
    loginIntent.current = 'confirm';
    if (!has) return setNotice('Add your details first.');
    show(user || cloud ? 'confirm' : 'login');
  }
  function sync() {
    task(async () => {
      const id = saved?.id || crypto.randomUUID();
      const r = await request({ id, account: user, action: 'save', version: saved?.version || 0, draft });
      setSaved(await r.json());
      setLocal(undefined);
      setCleanDraft(draft);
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
      setNotice('PDF download started. Your draft is still editable.');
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
  function choose(k: ResumeTemplate) {
    if (!basic.includes(k) && !cloud?.premium) {
      setMode('template');
      setPremium(k);
      return show('paid');
    }
    if (home && !has) {
      setDraft((d) => ({ ...d, theme: k, layout: 'standard' }));
      return show('create');
    }
    change({ theme: k, layout: 'standard' });
    close();
  }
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
    <button
      className="mini"
      onClick={async () => {
        waiting.current = true;
        if (!(await resumeAccess.current().catch(() => false)))
          setError('Access not confirmed yet. Check Membership before paying again.');
      }}
    >
      Refresh access
    </button>
  );
  const cancel = (
    <button className="btn white" onClick={close}>
      Keep editing
    </button>
  );
  const writer: Writer | undefined =
    user && cloud?.edits && user === cloud.account
      ? {
          remaining: cloud.edits,
          generate: async (input, baseline) => {
            try {
              const response = await request({
                account: user,
                action: 'generate',
                id: crypto.randomUUID(),
                confirm: true,
                pool: cloud.editPool,
                baseline,
                input,
              });
              return (await response.json()).revisions;
            } finally {
              await refresh().catch(() => setCloud(null));
            }
          },
        }
      : undefined;
  function modal() {
    switch (panel) {
      case 'store':
        return (
          <>
            <p>Local copies stay in this browser. Anyone using this browser profile can open them.</p>
            <Choice
              icon="doc"
              title={local ? 'Update local copy' : 'Save on this device'}
              onClick={() => {
                try {
                  saveLocal();
                  close();
                  setNotice('Saved on this device.');
                } catch {
                  setError('Could not save. Check the resume length and browser storage or download a backup.');
                }
              }}
            />
            <Choice icon="cloud" title="Save to my account" onClick={save} />
            <Choice icon="folder" title="My resumes" onClick={library} />
          </>
        );
      case 'library':
        return (
          <>
            {copies.length ? <p>Saved on this device</p> : <p>No local copies in this browser yet.</p>}
            {copies.map((copy) => (
              <div className="row split" key={copy.id}>
                <Choice
                  title={copy.draft.title}
                  note={copy.job.trim().split('\n')[0].slice(0, 80) || copy.draft.role || 'General resume'}
                  icon="doc"
                  onClick={() => switchDraft(copy.draft, null, '', undefined, copy)}
                />
                <button
                  className="mini"
                  onClick={() => {
                    setForget(copy);
                    show('forget');
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
            <Choice title="Account resumes" icon="cloud" onClick={draftList} />
            <Choice title="Import file or backup" icon="upload" onClick={() => show('import')} />
            <Choice title="Create a new resume" icon="plus" onClick={() => show('create')} />
          </>
        );
      case 'forget':
        return (
          forget && (
            <>
              <p>
                Remove “{forget.draft.title}” from this browser? Your open draft and account copies stay intact.
              </p>
              <button
                className="btn"
                onClick={() => {
                  try {
                    saveCopy(storageKey, forget, true);
                    if (local === forget.id) {
                      setLocal(undefined);
                      setCleanDraft(undefined);
                    }
                    setForget(undefined);
                    library();
                  } catch {
                    setError('Could not delete this local copy.');
                  }
                }}
              >
                Delete local copy
              </button>
              <button className="btn white" onClick={library}>
                Cancel
              </button>
            </>
          )
        );
      case 'versions':
        return (
          <>
            <p>These copies stay in this tab. Save a backup to reopen them later.</p>
            {master && (
              <Choice
                title="Original resume"
                note={master.title}
                icon="doc"
                onClick={() => {
                  setVersions(snapshot());
                  openLocal(master, '');
                }}
              />
            )}
            {snapshot().map((v, i) => (
              <Choice
                key={i}
                title={v.draft.title}
                note={(i ? '' : 'Current · ') + (v.job.trim().split('\n')[0].slice(0, 80) || 'General resume')}
                icon="case"
                onClick={() => {
                  if (i) {
                    setVersions(snapshot().filter((_, k) => k !== i));
                    openLocal(v.draft, v.job);
                  } else close();
                }}
              />
            ))}
            <button
              className="btn"
              onClick={() => {
                setUseMaster(true);
                setPanel('tailor');
              }}
            >
              New version from original
            </button>
            <button
              className="btn white"
              onClick={() => {
                const file = new Blob(
                  [JSON.stringify({ format: 'career-versions-1', master: master || draft, versions: snapshot() })],
                  { type: 'application/json' },
                );
                if (file.size > 5242880) {
                  setError('This backup exceeds 5 MB. Save each version separately.');
                  return;
                }
                download(file, 'Resume-versions.json');
              }}
            >
              Download backup
            </button>
            <p>Includes all versions and job descriptions. Keep the file private. Open it again with Import.</p>
          </>
        );
      case 'target':
        return (
          <>
            {role ? (
              <p>
                <strong>{role}</strong>
              </p>
            ) : (
              <p>Start with the role you want.</p>
            )}
            {truncated && <p>Showing the first 12,000 characters. Keep the requirements you want to match.</p>}
            <textarea
              id="job"
              maxLength={12000}
              aria-label="Job description"
              placeholder="Paste the job description"
              value={incoming}
              onChange={(e) => setIncoming(e.target.value)}
            />
            <button
              className="btn"
              disabled={!incoming.trim() && !role}
              onClick={() => {
                setRaw('');
                setColumns(false);
                setPanel('import');
              }}
            >
              Choose resume
            </button>
            <button className="btn white" disabled={!incoming.trim() && !role} onClick={() => setPanel('create')}>
              Create from scratch
            </button>
            {cloud?.list.map((item) => (
              <Choice
                key={item.id}
                title={item.title}
                icon="doc"
                onClick={() =>
                  task(async () => {
                    const record = await (await request(undefined, item.id)).json();
                    const d = readDraft(record.draft);
                    setSavedInput(d);
                    setRaw(plain(d));
                    setColumns(false);
                    setPanel('review');
                  })
                }
              />
            ))}
          </>
        );
      case 'import':
        return (
          <>
            <p>Choose a PDF or DOCX up to 10 MB, or a versions backup (JSON). Files are read on this device.</p>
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
              note="Nora Bennett · Product Design"
              icon="user"
              onClick={() => {
                setColumns(false);
                setPanel('review');
                setSavedInput(seed);
              }}
            />
          </>
        );
      case 'tailor':
        return (
          <Guide
            writer={writer}
            engine={engine}
            theme={draft.theme}
            layout={draft.layout}
            current={useMaster && master ? master : draft}
            postingText={useMaster ? '' : job}
            origin={
              master && (
                <div className="gfType">
                  <button type="button" aria-pressed={useMaster} onClick={() => setUseMaster(true)}>
                    Original
                  </button>
                  <button type="button" aria-pressed={!useMaster} onClick={() => setUseMaster(false)}>
                    Current version
                  </button>
                </div>
              )
            }
            raw={plain(useMaster && master ? master : draft)}
            columns={false}
            manual={close}
            finish={(base, final, posting) => {
              setMaster(master || base);
              setVersions(snapshot());
              openLocal(final, posting);

              setBack(basic.includes(base.theme) || cloud?.premium ? [base] : []);
            }}
          />
        );
      case 'paste':
        return (
          <>
            <p>Paste your resume. Your text stays on this device.</p>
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
                setPanel('review');
              }}
            >
              Review resume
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
                  setCleanDraft(undefined);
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
              Use two or three achievements to draft a letter for a specific job. Career Pro includes cover letters
              for $19.99 a month. Renews until canceled.
            </p>
            <a
              className="btn"
              onClick={openAccount}
              href="/pricing?from=resume"
              target="_blank"
              rel="noopener noreferrer"
            >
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
            <Choice title="My resumes" icon="folder" onClick={library} />
            <Choice title="Resume versions" icon="undo" onClick={() => show('versions')} />
            <Choice title="Import file or backup" icon="upload" onClick={() => show('import')} />
            <Choice title="Advanced tailoring" icon="case" onClick={() => show('tailor')} />
            <Choice
              title="Create a copy"
              icon="plus"
              onClick={() => {
                setSaved(null);
                setLocal(undefined);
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
            <Link className="choice" href="/workspace/resumes?view=projects">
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
            <div className="layoutChoices">
              {(['application', 'portfolio'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={draft.layout === key}
                  onClick={() => {
                    if (home && !has) {
                      setDraft((d) => ({ ...d, layout: key, theme: 'classic' }));
                      return show('create');
                    }
                    if (draft.layout !== key) change({ layout: key, theme: 'classic' });
                    close();
                  }}
                >
                  <span aria-hidden="true" className={'layoutThumb ' + key}>
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>
                    <b>{key === 'application' ? 'Application' : 'Portfolio'}</b>
                    <small>
                      {key === 'application'
                        ? 'Single column for online applications'
                        : 'Visual layout for sharing directly'}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            <div className="picks">
              {[...basic, ...RESUME_TEMPLATE_IDS.filter((k) => !basic.includes(k))].map((k) => (
                <button
                  className={'pick ' + (k === draft.theme && draft.layout === 'standard' ? 'active' : '')}
                  key={k}
                  aria-pressed={k === draft.theme && draft.layout === 'standard'}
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
                Upload a copy of this PDF to the ATS checker. Your original scan stays available. This uses the
                original job description, if any.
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
                      throw Error(
                        'Could not recheck this file. Your original scan and local draft are unchanged.',
                      );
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
                  <b>{skillLabel(s.term)}</b>
                  {s.state === 'supported'
                    ? 'Supported'
                    : s.state === 'ambiguous'
                      ? 'Needs an example'
                      : 'Check your experience'}
                </div>
              ))}
              <p>This score measures resume structure. Each employer has its own hiring criteria.</p>
              <button className="btn" onClick={() => show('tailor')}>
                Tailor to this job <Icon name="right" />
              </button>
              <button
                className="btn"
                onClick={() => {
                  resetStudio();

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
              onClick={openAccount}
              href={api.googleAuthUrl(
                typeof window === 'undefined'
                  ? '/resume-builder'
                  : window.location.origin + '/workspace/resumes/new',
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
                  if (!(await resumeAccess.current().catch(() => false)))
                    setError('Sign in first, then try again.');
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
              <a
                className="link"
                onClick={openAccount}
                href="/pricing?from=resume"
                target="_blank"
                rel="noopener noreferrer"
              >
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
            <button className="btn" onClick={() => show('create')}>
              Start a new resume
            </button>
            <Link className="choice" href="/workspace/resumes?view=projects">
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
                    await request({ ...deletion, account: user, action: 'delete' });
                    if (saved?.id === deletion.id) {
                      setSaved(null);
                      setCleanDraft(undefined);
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
                    ? 'Get editable Word files with the $9.99 Full Career Report or Career Pro at $19.99/month.'
                    : cloud?.reports
                      ? 'Your report edits are used. Career Pro includes 20 shared AI edits per month.'
                      : 'The $9.99 Full Career Report includes 3 edits. Career Pro includes 20 shared edits per month.'}
            </p>
            <a
              className="btn"
              onClick={openAccount}
              href={cloud?.pro ? '/workspace?tab=membership' : '/pricing'}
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
                  const r = await request({ account: user, action: 'word', draft });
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
            {!suggestion && editSource === 'experience' && draft.jobs.length > 1 && (
              <label>
                Choose role
                <select
                  value={target}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    setTarget(i);
                    setLineIndex(draft.jobs[i].lines.split('\n').findIndex((l) => l.trim()));
                  }}
                >
                  {draft.jobs.map((j, i) => (
                    <option key={i} value={i} disabled={!j.lines.trim()}>
                      {j.title || 'Role ' + (i + 1)} {j.company}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="note">
              <small>
                {editSource === 'summary'
                  ? 'Professional summary'
                  : editSource === 'projects'
                    ? 'Projects'
                    : 'Work experience'}
              </small>
              {suggestion
                ? editLines[lineIndex]
                : editLines.map(
                    (line, i) =>
                      line.trim() && (
                        <label key={i} className="linepick">
                          <input
                            type="radio"
                            name="line"
                            checked={i === lineIndex}
                            onChange={() => setLineIndex(i)}
                          />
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
                    const lines = editLines
                      .map((line, index) => (index === lineIndex ? suggestion : line))
                      .join('\n');
                    if (editSource === 'experience')
                      change({ jobs: draft.jobs.map((j, i) => (i === target ? { ...j, lines } : j)) });
                    else change({ [editSource]: lines });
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
                  Only the selected line and optional target role go to DeepSeek. Remove personal details. A
                  successful suggestion uses one {cloud?.editPool === 'report' ? 'one-time report' : 'monthly'}{' '}
                  edit, even if you keep your original.
                </p>
                {lineIndex >= 0 && editLines[lineIndex]?.length > 1800 && (
                  <p role="alert">Shorten the selected line to 1,800 characters before requesting an edit.</p>
                )}
                {lineIndex < 0 && <p role="status">The original line changed. Choose a line above to improve.</p>}
                <button
                  className="btn"
                  disabled={
                    !cloud?.edits ||
                    lineIndex < 0 ||
                    !editLines[lineIndex]?.trim() ||
                    editLines[lineIndex].length > 1800 ||
                    busy
                  }
                  onClick={() =>
                    task(async () => {
                      try {
                        const r = await request({
                          account: user,
                          action: 'edit',
                          role: audience,
                          section: editSource,
                          text: editLines[lineIndex],
                          id: crypto.randomUUID(),
                          confirm: true,
                          pool: cloud?.editPool,
                        });
                        setSuggestion((await r.json()).suggestion);
                      } finally {
                        await refresh().catch(() => setCloud(null));
                      }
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
  const setup = panel === 'create' || panel === 'review';
  const initial = savedInput || { ...empty(draft.theme), layout: draft.layout };
  return (
    <main id="main" data-clarity-mask="true" className="builderProject">
      <DraftExit
        answers={pendingAnswers}
        changes={dirty && has}
        versions={versions.length > 0}
        saveLocal={status !== 'loading' && !busy ? saveLocal : undefined}
        updating={!!local}
      />
      {setup ? (
        <div className="resumeStudio">
          <Setup
            onPending={setPendingAnswers}
            key={panel}
            engine={engine}
            initial={initial}
            text={panel === 'review' && !savedInput ? raw : undefined}
            columns={columns}
            created={panel === 'create'}
            target={role}
            posting={incoming}
            pick={() => file.current?.click()}
            back={close}
            finish={(data, jd, corrected) =>
              switchDraft(data.d, null, panel === 'review' ? corrected || raw : '', {
                base: data.base,
                job: jd,
                created: panel === 'create',
                report: data,
              })
            }
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      ) : home ? (
        <StartPanel
          hasDraft={has}
          onFile={importFile}
          onAction={(a) => {
            if (a === 'continue') setHome(false);
            if (a === 'drafts') library();
            if (a === 'paste') show('review');
            if (a === 'demo') {
              show('review');
              setSavedInput(seed);
            }
            if (a === 'create' || a === 'target') show(a);
            if (a === 'preview') {
              const data = generate(seed, seed.role, '', 'expert');
              switchDraft(data.d, null, '', { base: seed, report: data, created: false, job: '' });
            }
          }}
        />
      ) : (
        <div className="resumeStudio">
          <Studio
            onPending={setPendingAnswers}
            key={epoch}
            records={records}
            d={draft}
            result={result}
            renderError={renderError}
            engine={engine}
            report={report}
            job={job}
            setJob={setJob}
            change={(d) => change(d, true)}
            undo={back.length ? () => undo() : undefined}
            save={() => show('store')}
            more={() => show('more')}
            continueLetter={forLetter ? openLetter : undefined}
            home={() => {
              setHome(true);
              window.scrollTo(0, 0);
            }}
            pdf={pdf}
            word={paidWord}
            pro={!!cloud?.premium}
            premium={choose}
            status={
              dirty
                ? saved || local
                  ? 'Unsaved changes'
                  : 'Not saved'
                : local
                  ? 'Saved locally'
                  : saved
                    ? 'Saved'
                    : 'Local draft'
            }
            regenerate={(data, jd) => {
              setMaster(master || data.base);
              setVersions(snapshot());
              openLocal(data.d, jd);
              setReport(data);
            }}
            polish={{
              access: cloud,
              writer,
              loading: status === 'loading',
              signedIn: !!user,
              open: openAccount,
              cancel: () => {
                waiting.current = false;
                awaitingPlan.current = false;
                bridge.current?.close();
              },
              refresh: async () => {
                waiting.current = true;
                return resumeAccess.current().catch(() => false);
              },
            }}
            ai={(section) => {
              setMode('edits');
              setPremium(null);
              setSuggestion('');
              setAudience(draft.role.slice(0, 100));
              const source = section === 'summary' || section === 'projects' ? section : 'experience';
              const i = Math.max(
                0,
                draft.jobs.findIndex((j) => j.lines.trim()),
              );
              setTarget(i);
              setEditSource(source);
              setLineIndex(
                (source === 'experience' ? draft.jobs[i].lines : draft[source])
                  .split('\n')
                  .findIndex((l) => l.trim()),
              );
              show(cloud?.edits ? 'improve' : 'paid');
            }}
            preview={start === 'preview' && epoch === 0}
            tip={tip}
            tipKey={tipKey}
            hideTip={() => setTip('')}
            recheck={
              recheck
                ? () => {
                    setDelta(undefined);
                    setRevision('');
                    show('recheck');
                  }
                : undefined
            }
          />
        </div>
      )}
      <div
        className="rb studio"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (panel === 'import' && e.dataTransfer.files[0]) void fileHandler.current(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          hidden
          accept=".pdf,.docx,.json"
          ref={file}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void fileHandler.current(f);
          }}
        />
        {panel && !setup && (
          <Modal completed={!!revision} panel={panel} key={panel} close={close} busy={busy}>
            <div
              className="modalbody"
              inert={busy}
              onDragOver={panel === 'import' ? (e) => e.preventDefault() : undefined}
            >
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
      </div>
    </main>
  );
}
