import { skillLabel } from '@/lib/skill-label';
import { useState, useEffect, useRef, useMemo } from 'react';
import { type Draft, type Output, plain, position, basic, type ResultData } from '@/lib/builder-model';
import { type Generated, type ChangeKey, labels, generate, revise, valueOf } from '@/lib/builder-studio';
import { isResumeTemplate, type ResumeTemplate } from '@/lib/resume-templates';
import { detectStage, supportedFocus, type Stage } from '@/lib/builder-strategy';
import { type Level } from '@/lib/builder-path';
import { reviewChecks } from '@/lib/builder-writing';
import { noSignals } from '@/lib/builder-guide';
import { type Engine } from './local';
import {
  Action,
  StudioIcon,
  Field,
  Setting,
  Preview,
  usePaper,
  Tile,
  Premium,
  Modal,
  theme,
  look,
  themes,
} from './StudioControls';
import { originalMaterial } from '@/lib/builder-material';
import { Paper } from './Shared';
import { revisionHighlight, newPhrases } from '@/lib/builder-highlights';
import { versionChanges } from '@/lib/builder-versions';
import { Polish, type PolishTools, type Scope } from './Polish';
import { PostingField } from './PostingField';
import { EducationFields } from './EducationFields';
import { ResumeChoices } from './ResumeChoices';
import { Work } from './Work';
import { Setup } from './Setup';
const clean = (x: string) => x.replace(/^[•*-]\s*/gm, '').trim();
const icons: Record<string, string> = {
  personal: 'user',
  role: 'user',
  summary: 'doc',
  jobs: 'case',
  projects: 'folder',
  skills: 'skills',
  education: 'school',
  certifications: 'shield',
  other: 'plus',
};
const actions = ['Review', 'Edit', 'Design', 'Job match'];
type Props = {
  d: Draft;
  records: WeakMap<Draft, Progress>;
  engine: Engine;
  result: Output | null;
  renderError: string;
  job: string;
  setJob: (v: string) => void;
  report?: Generated;
  change: (d: Draft) => void;
  undo?: () => void;
  save: () => void;
  more: () => void;
  continueLetter?: () => void;
  home: () => void;
  pdf: () => void;
  word?: () => void;
  pro: boolean;
  premium: (k: ResumeTemplate) => void;
  status: string;
  onPending: (pending: boolean) => void;
  regenerate: (data: Generated, jd: string) => void;
  polish: PolishTools;
  ai: (section: string) => void;
  tip?: string;
  tipKey?: string;
  hideTip: () => void;
  recheck?: () => void;
  preview: boolean;
};
type Decisions = Record<string, string>;
type Restore = Record<string, Record<number, boolean>>;
export type Progress = { beforeAI?: Draft; dec: Decisions; restore: Restore; detached: boolean; cur: number };
type Check = Extract<ResultData, { score: number }>;

// Show only words still in this version. A declined change must not linger on the results screen.
function draftHighlight(d: Draft, report: Generated) {
  const sources = d.jobs.map((job, i) => ({ id: 'job' + i, lines: job.lines, label: 'Work experience' }));
  sources.push({ id: 'projects', lines: d.projects, label: 'Projects' });
  for (const source of sources) {
    const included = new Set(source.lines.split('\n'));
    const lines = (report.review.choices[source.id] || [])
      .filter((row) => row.evidence.length > 1 && row.before !== row.after)
      .flatMap((row) => row.after.split('\n'))
      .filter((line) => included.has(line) && line.trim())
      .map((line) => line.replace(/^\s*[•*-]\s+/, ''));
    if (lines.length) return { ...source, text: lines.find((line) => /\d/.test(line)) || lines[0] };
  }
}
function useCheck(engine: Engine, result: Output | null, job: string) {
  const [state, set] = useState<{ result: Output; job: string; data?: Check }>();
  useEffect(() => {
    if (!result) return;
    let live = true;
    const id = setTimeout(async () => {
      try {
        const r = await engine.run({ type: 'check', pdf: result.pdf, job });
        if (live && 'score' in r) set({ result, job, data: r });
      } catch {
        if (live) set({ result, job });
      }
    }, 130);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [engine, result, job]);
  return state && state.result === result && state.job === job ? state : null;
}
export function Studio({
  records,
  d,
  engine,
  result,
  renderError,
  job,
  setJob,
  report,
  change: commit,
  undo,
  save,
  more,
  continueLetter,
  home,
  pdf,
  word,
  pro,
  premium,
  status,
  regenerate,
  onPending,
  ai,
  polish,
  tip,
  tipKey,
  hideTip,
  recheck,
  preview: showFull,
}: Props) {
  const [tab, setTab] = useState(!tip && report ? 4 : 1),
    [mobile, setMobile] = useState(false),
    [zoom, setZoom] = useState(100),
    [modal, setModal] = useState(showFull ? 'full' : ''),
    [notice, setNotice] = useState('');
  const [open, openSection] = useState(
      tipKey === 'contact' ? 'personal' : tipKey?.startsWith('position-') ? 'jobs' : tipKey || 'summary',
    ),
    [alt, setText] = useState(''),
    [jd, setPosting] = useState(job),
    [editingJob, editJob] = useState(false),
    [chosenTheme, setChosenTheme] = useState(''),
    [tailoring, start] = useState(false);

  const [comparison, setComparison] = useState<'changes' | 'earlier' | 'current'>('changes');
  const [scope, setScope] = useState<Scope>();
  const launch = (scope: Scope) => {
    setModal('');
    setScope(scope);
  };
  const stopPolish = () => {
    polish.cancel();
    setScope(undefined);
  };
  const [selected, selectChange] = useState<{ draft: Draft; idx: number }>();
  const [area, setArea] = useState<'jobs' | 'summary' | 'projects' | 'other'>('summary');
  const {
    dec,
    restore,
    detached,
    cur: remember,
  } = records.get(d) ?? { dec: {} as Decisions, restore: {} as Restore, detached: false, cur: 0 };
  const changes = (report?.changes || []).filter(
    (x) => !detached || (!x.id.startsWith('job') && x.id !== 'summary'),
  );
  const cur = Math.min(selected?.draft === d ? selected.idx : remember, Math.max(changes.length - 1, 0));
  const change = changes[cur],
    active = look(d);
  const lines = change && report?.review.choices[change.id];
  const canPick =
    lines &&
    lines.length > 1 &&
    lines.map((l) => l.after).join('\n') === change.after &&
    (change.id.startsWith('job') || change.id === 'projects') &&
    (dec[change.id] !== 'Edited' || !!restore[change.id]) &&
    dec[change.id] !== 'Original';
  const lineFlags = (change && restore[change.id]) || {};
  const combined = (flags: Record<number, boolean>) =>
    (lines || [])
      .map((l, i) => (flags[i] ? l.before : l.after))
      .filter(Boolean)
      .join('\n');
  const resultText =
    change &&
    (canPick
      ? combined(restore[change.id] || {})
      : dec[change.id] === 'Edited'
        ? valueOf(d, change.id)
        : change.after);
  const issues = reviewChecks(d, report?.base || d);
  const check = useCheck(engine, result, job);
  const doc = { pages: result?.pages, error: !!renderError, ...check?.data };
  const left = useRef<HTMLElement>(null);
  const close = () => setModal('');
  const scroll = () => {
    window.scrollTo(0, 0);
    if (left.current) left.current.scrollTop = 0;
  };
  function switchTo(v: number, k?: string) {
    setTab(v);
    if (k) openSection(k);
    setMobile(false);
    scroll();
  }
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(id);
  }, [notice]);
  function edit(next: Draft, patch: Partial<Progress> = {}) {
    const progress = { beforeAI: records.get(d)?.beforeAI, cur, dec, restore, detached, ...patch };
    const enriched = report?.review.enriched;
    if (
      report &&
      enriched &&
      next.summary === enriched &&
      (next.education !== report.d.education ||
        next.projects !== report.d.projects ||
        next.jobs.length !== report.d.jobs.length ||
        next.jobs.some((j, i) => j.lines !== report.d.jobs[i]?.lines))
    ) {
      next = { ...next, summary: report.review.summaries.find((s) => s !== enriched) ?? report.base.summary };
      progress.dec = { ...progress.dec, summary: 'Edited' };
    }
    records.set(next, progress);
    commit(next);
  }
  function put(id: ChangeKey, v: string) {
    return revise(d, id, v);
  }
  function update<K extends keyof Draft>(k: K, v: Draft[K], fields?: Partial<Draft>) {
    const next = { ...d, ...fields, [k]: v };
    const marks = { ...dec },
      flags = { ...restore };
    let removed = detached;
    if (
      k === 'jobs' &&
      (next.jobs.length < d.jobs.length ||
        d.jobs.some((job, i) => job.company !== next.jobs[i]?.company || job.title !== next.jobs[i]?.title))
    ) {
      removed = true;
      if (report && next.summary === report.d.summary && next.jobs.length < d.jobs.length) {
        next.summary = report.base.summary;
        marks.summary = 'Edited';
      }
    }
    for (const c of changes) {
      if (valueOf(next, c.id) !== valueOf(d, c.id)) {
        marks[c.id] = 'Edited';
        delete flags[c.id];
      }
    }
    edit(next, { dec: marks, restore: flags, detached: removed });
  }
  function flip(i: number) {
    const current = lineFlags;
    const flags = { ...current, [i]: !current[i] };
    edit(put(change.id, combined(flags)), {
      restore: { ...restore, [change.id]: flags },
      dec: { ...dec, [change.id]: 'Edited' },
    });
  }
  function resolve(yes: boolean) {
    const c = change;
    const marks = { ...dec, [c.id]: yes ? (dec[c.id] === 'Edited' ? 'Edited' : 'Used') : 'Original' };
    const next = changes.findIndex((x, i) => i > cur && !marks[x.id]);
    const idx = next >= 0 ? next : changes.findIndex((x) => !marks[x.id]);
    const flags = { ...restore };
    if (!yes) delete flags[c.id];
    edit(put(c.id, yes ? resultText : c.before), { dec: marks, restore: flags, cur: idx < 0 ? cur : idx });
    if (idx < 0) {
      switchTo(1, 'summary');
      setNotice('Review complete. Edit or download your resume.');
    }
    scroll();
  }
  const done = changes.filter((c) => dec[c.id]).length;
  const canDownload = !!result && !!plain(d).trim() && !renderError;
  const saveOrUndo = (
    <>
      <Action n="undo" label="Undo" disabled={!undo} onClick={undo} />
      <Action n="save" c="save" onClick={save}>
        Save
      </Action>
    </>
  );
  const dl = (
    <Action
      n="download"
      c="primary pdfbtn"
      onClick={() => {
        close();
        pdf();
      }}
      disabled={!canDownload}
    >
      Download PDF
    </Action>
  );
  const preview = <Preview doc={doc} zoom={zoom} onZoom={setZoom} expand={() => setModal('full')} />;
  const field = (k: 'role' | 'name' | 'contact', title: string, rows?: number) => (
    <Field title={title} data-key={k} v={d[k]} put={(v) => update(k, v)} rows={rows} />
  );
  function choose(k: string) {
    if (isResumeTemplate(k) && !basic.includes(k) && !pro) {
      setChosenTheme(k);
      setModal('premium');
      return;
    }
    edit(theme(d, k));
    close();
    switchTo(2);
  }
  if (tailoring)
    return (
      <Setup
        onPending={onPending}
        initial={d}
        target={report?.role}
        occupation={report?.occupation}
        stage={report?.stage}
        posting={job}
        engine={engine}
        created={false}
        back={() => start(false)}
        finish={regenerate}
      />
    );
  const details = (
    <>
      <div className="row between">
        <h2>Resume details</h2>
        <Action
          c="text"
          end="right"
          onClick={() => {
            scroll();
            start(true);
          }}
        >
          Improve draft
        </Action>
      </div>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
        <div key={k} className={'fold ' + (open === k ? 'active' : '')}>
          <Action
            n={icons[k]}
            end="down"
            aria-expanded={open === k}
            onClick={() => openSection(open === k ? '' : k)}
          >
            <span>
              {labels[k]}
              {open !== k && (
                <small>
                  {k === 'personal'
                    ? d.name
                    : k === 'jobs'
                      ? d.jobs
                          .map((x) => x.company || x.title)
                          .filter(Boolean)
                          .join(' · ') || 'Add a role'
                      : d[k] || 'Add details'}
                </small>
              )}
            </span>
          </Action>
          {open === k && (
            <div className="inner">
              {k === 'personal' ? (
                <>
                  {field('name', 'Full name')}
                  {field('role', 'Headline')}
                  {field('contact', 'Email, location & links', 2)}
                </>
              ) : k === 'jobs' ? (
                <>
                  {d.jobs.map((j, i) => (
                    <Work key={i} i={i} j={j} jobs={d.jobs} change={(jobs) => update('jobs', jobs)} />
                  ))}
                  <Action
                    c="text"
                    n="plus"
                    disabled={d.jobs.length >= 50}
                    onClick={() => update('jobs', d.jobs.concat(position()))}
                  >
                    Add another role
                  </Action>
                </>
              ) : k === 'education' ? (
                <EducationFields editing draft={d} change={values => update('education', values.education, values)} />
              ) : k === 'skills' ? (
                <ResumeChoices
                  editing
                  field={k}
                  value={d[k]}
                  role={d.role || d.jobs[0]?.title || ''}
                  change={(v) => update(k, v)}
                />
              ) : (
                <textarea
                  data-key={k}
                  aria-label={labels[k]}
                  rows={k === 'summary' ? 6 : 5}
                  value={d[k]}
                  onChange={(e) => update(k, e.target.value)}
                />
              )}
              {['summary', 'jobs', 'projects', 'other'].includes(k) && (
                <div className="row between">
                  <Action
                    n="spark"
                    c="text"
                    onClick={() => {
                      setArea(k as typeof area);
                      setModal('rewrite');
                    }}
                  >
                    Improve wording
                  </Action>
                  <Action c="soft" onClick={() => openSection('')}>
                    Done
                  </Action>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </>
  );
  const options = (
    <>
      <div className="row between">
        <h3>Template</h3>
        <Action c="text" end="right" onClick={() => setModal('templates')}>
          View all
        </Action>
      </div>
      <div className="tiles">
        {[active, ...['application', 'portfolio', 'modern'].filter((k) => k !== active).slice(0, 2)].map((k) => (
          <Tile
            key={k}
            engine={engine}
            item={themes.find((t) => t.key === k)!}
            active={active === k}
            onClick={() => choose(k)}
          />
        ))}
      </div>
      {d.layout !== 'standard' && (
        <>
          <h3>Accent color</h3>
          <div className="row colors">
            {Object.entries({ forest: '#006454', navy: '#27578a', clay: '#a04427', ink: '#363636' }).map(
              ([k, v]) => (
                <Action
                  key={k}
                  c="round"
                  n={(d.tone || 'forest') === k ? 'check' : undefined}
                  label={k}
                  aria-pressed={(d.tone || 'forest') === k}
                  style={{ background: v }}
                  onClick={() => update('tone', k as Draft['tone'])}
                />
              ),
            )}
          </div>
          <div className="pair">
            <Setting
              title="Name font"
              v={d.typeface || 'Serif'}
              put={(v) => update('typeface', v)}
              opts={{ Serif: 'Serif', Sans: 'Sans serif' }}
            />
            <Setting
              title="Text size"
              v={d.scale || 0}
              put={(v) => update('scale', Number(v) as Draft['scale'])}
              opts={{ '-0.5': 'Small', 0: 'Regular', 0.5: 'Large' }}
            />
          </div>
        </>
      )}
      <div className="pair">
        <Setting
          title="Spacing"
          v={d.spacing}
          put={(v) => update('spacing', v)}
          opts={{ compact: 'Compact', standard: 'Automatic', roomy: 'Relaxed' }}
        />
        {d.layout === 'application' && (
          <Setting
            title="Margins"
            v={d.inset || 45}
            put={(v) => update('inset', Number(v) as Draft['inset'])}
            opts={{ 34: 'Narrow', 45: 'Regular', 56: 'Wide' }}
          />
        )}
      </div>
      <Setting
        title="Show first after summary"
        v={d.emphasis}
        put={(v) => update('emphasis', v as Draft['emphasis'])}
        opts={{
          experience: 'Work experience',
          ...(d.skills ? { skills: 'Skills' } : {}),
          ...(d.projects ? { projects: 'Projects' } : {}),
          ...(d.education ? { education: 'Education' } : {}),
        }}
      />
      <Action
        c="text"
        n="undo"
        onClick={() =>
          edit({
            ...theme(d, 'application'),
            inset: 45,
            spacing: 'standard',
            tone: 'forest',
            scale: 0,
            typeface: 'Serif',
            emphasis: 'experience',
          })
        }
      >
        Reset design
      </Action>
    </>
  );
  const polishButton = (
    <Action n="spark" c="soft polishBtn" onClick={() => launch('all')}>
      Generate with AI{polish.writer ? ' · ' + polish.writer.remaining + ' left' : ''}
    </Action>
  );
  const beforeAI = records.get(d)?.beforeAI;
  const finished = tab === 4;
  const recap = beforeAI && finished ? revisionHighlight(beforeAI, d) : undefined;
  const wordExport = beforeAI && pro && word;
  const togglePreview = () => {
    setMobile(!mobile);
    scroll();
  };
  const compareVersions = () => {
    setComparison('changes');
    setModal('versions');
  };
  const canWrite = !!(d.summary.trim() || d.projects.trim() || d.jobs.some((j) => j.lines.trim()));
  const differences = beforeAI ? versionChanges(beforeAI, d) : [];
  const designOf = (item: Draft) => {
    const parts = [themes.find((t) => t.key === look(item))?.name || look(item), item.spacing + ' spacing'];
    const first = {
      education: 'Education',
      projects: 'Projects',
      experience: 'Work experience',
      skills: 'Skills',
    }[item.emphasis];
    if (item.emphasis !== beforeAI?.emphasis || d.emphasis !== beforeAI?.emphasis) parts.push(first + ' first');
    return parts.join(' · ');
  };
  if (beforeAI && designOf(beforeAI) !== designOf(d))
    differences.push({ label: 'Layout', before: designOf(beforeAI), after: designOf(d) });
  const layoutName = themes.find((t) => t.key === active)?.name;
  const highlight = finished && report && !detached && !beforeAI ? draftHighlight(d, report) : undefined;
  const matchCount = doc.skills?.filter((skill) => skill.state === 'supported').length;
  const matchText =
    jd !== job
      ? 'Review your edited job description'
      : !job.trim()
        ? 'Compare with a job description'
        : renderError || (check && !check.data)
          ? 'Check unavailable'
          : !doc.skills
            ? 'Checking…'
            : doc.skills.length
              ? matchCount +
                ' of ' +
                doc.skills.length +
                ' required skill' +
                (doc.skills.length === 1 ? '' : 's') +
                ' supported'
              : 'No specific skills detected';
  const restoreEarlier = () => {
    if (!beforeAI) return;
    commit(beforeAI);
    close();
    switchTo(4);
    setNotice('Previous draft restored. Undo to return to the AI version.');
  };
  const readyView = (
    <div className={beforeAI ? 'readyView aiReady' : 'readyView'}>
      <div className="intro">
        <h1>
          {beforeAI ? 'Your AI resume is ' : 'Your resume is '}
          <em>ready</em>
        </h1>
        <p>
          {!beforeAI && (basic.includes(d.theme) ? 'Free PDF · ' : 'Premium template · ')}
          {layoutName} ·{' '}
          {result ? result.pages.length + ' page' + (result.pages.length === 1 ? '' : 's') : 'Preparing preview…'}
        </p>
      </div>
      {beforeAI && result?.pages[0] && !renderError && (
        <button type="button" className="resumePeek" onClick={togglePreview} aria-label="Open resume preview">
          <span aria-hidden="true">
            <Paper pages={result.pages.slice(0, 1)} />
          </span>
          <b>
            <StudioIcon n="expand" />
            Full preview
          </b>
        </button>
      )}
      <div className={'finishTools' + (wordExport ? ' withWord' : '')}>
        {dl}
        {wordExport && (
          <Action n="doc" c="outline wordButton" onClick={wordExport}>
            Export Word
          </Action>
        )}
        <Action n="pencil" c="outline" onClick={() => switchTo(1)}>
          Edit resume
        </Action>
        <Action n="grid" c="outline" onClick={() => switchTo(2)}>
          Templates
        </Action>
      </div>
      {changes.length > 0 && !beforeAI && (
        <div className="appliedChanges">
          <div className="row between">
            <b>{highlight?.label || (changes.length === 1 ? '1 suggestion' : changes.length + ' suggestions')}</b>
            <Action
              c="text"
              onClick={() => {
                const idx = changes.findIndex((c) => c.id === highlight?.id);
                if (idx >= 0) selectChange({ draft: d, idx });
                switchTo(0);
              }}
            >
              Review changes
            </Action>
          </div>
          {highlight && <p>{highlight.text}</p>}
        </div>
      )}
      {beforeAI && (
        <div className="revisionSummary">
          <h2>
            <StudioIcon n="check" />
            {differences.length ? 'What changed' : 'Review your versions'}
          </h2>
          {recap?.example && (
            <div className="rewriteQuote">
              <b>{recap.example.label}</b>
              <p>{recap.example.text}</p>
            </div>
          )}
          {!!recap?.added.length && (
            <div className="skillAdditions">
              <b>Skills added</b>
              <span>{recap.added.join(' · ')}</span>
            </div>
          )}
          {!recap?.example && !recap?.added.length && (
            <p>
              {differences.map((change) => change.label).join(' · ') || 'Both versions have the same content.'}
            </p>
          )}
          <Action c="outline" n="eye" onClick={compareVersions}>
            Compare versions
          </Action>
        </div>
      )}
      <div className="draftChecks">
        <Action n="target" end="right2" label="Job match" onClick={() => switchTo(3)}>
          <span>
            <b>Job match</b>
            <small>{matchText}</small>
          </span>
        </Action>
        <Action n="checklist" end="right2" label="Check my resume" onClick={() => setModal('checks')}>
          <span>
            <b>Check my resume</b>
            <small>
              {doc.score !== undefined
                ? 'Structure score · ' + doc.score + '/100'
                : check || renderError
                  ? 'Score unavailable'
                  : 'Checking structure…'}
            </small>
          </span>
        </Action>
      </div>
      {!beforeAI && canWrite && (
        <div className="finishCard polishEntry">
          <h2>
            <StudioIcon n="spark" />
            AI resume
          </h2>
          <p>
            {d.role.trim() ? (
              <>
                Tailor your summary, experience and layout for <strong>{d.role.trim()}</strong>.
              </>
            ) : (
              'Highlight achievements and format your resume around your experience.'
            )}
          </p>
          <Action c="outline" disabled={polish.loading} onClick={() => launch('all')}>
            {polish.loading ? 'Checking access…' : 'Generate with AI'}
          </Action>
          <span>
            {polish.writer
              ? polish.writer.remaining + ' AI edit' + (polish.writer.remaining === 1 ? '' : 's') + ' left'
              : polish.access?.pro
                ? 'Check membership'
                : polish.signedIn && !polish.access
                  ? 'Check access'
                  : 'Optional · Paid feature'}
          </span>
        </div>
      )}
      {beforeAI && (
        <div className="finishLinks revisionLinks">
          <Action c="text" onClick={restoreEarlier}>
            Restore previous draft
          </Action>
          <Action c="text" onClick={() => launch('all')}>
            Generate again
          </Action>
        </div>
      )}
    </div>
  );
  const compare = (
    <>
      {!job.trim() || editingJob ? (
        <>
          <PostingField value={jd} change={setPosting} />
          <div className="row between">
            {job.trim() ? (
              <Action
                c="text"
                onClick={() => {
                  setPosting(job);
                  editJob(false);
                }}
              >
                Cancel
              </Action>
            ) : (
              <Action
                c="text"
                onClick={() =>
                  setPosting(
                    'Product Designer\nRequired qualifications\n- Experience with Figma and HTML.\n- Proficiency in SQL.\nPreferred qualifications\n- Experience with Sketch.',
                  )
                }
              >
                Try a sample job
              </Action>
            )}
            <Action
              c="primary"
              end="right"
              disabled={!jd.trim() || !canDownload}
              onClick={() => {
                setJob(jd);
                editJob(false);
                scroll();
              }}
            >
              Compare
            </Action>
          </div>
        </>
      ) : (
        <div className="box results">
          <h3 aria-live="polite">{matchText}</h3>
          <Action n="pencil" c="text" onClick={() => editJob(true)}>
            Edit job description
          </Action>
          {doc.skills?.map((s, i) => (
            <div className="row between skill" key={i}>
              <b>{skillLabel(s.term)}</b>
              {s.state === 'supported' ? (
                <span className="good">Supported</span>
              ) : (
                <Action c="text" onClick={() => switchTo(1, 'jobs')}>
                  Add evidence
                </Action>
              )}
            </div>
          ))}
          <div className="matchTools">
            <Action
              c="soft"
              end="right"
              onClick={() => {
                scroll();
                start(true);
              }}
            >
              Tailor to this job
            </Action>
            {polishButton}
          </div>
        </div>
      )}
    </>
  );
  const reviewView = (
    <>
      {change ? (
        <>
          <div className="row between count">
            <h3>{change.label}</h3>
            <div className="row controls">
              <Action
                n="left2"
                label="Previous change"
                disabled={!cur}
                onClick={() => selectChange({ draft: d, idx: cur - 1 })}
              />
              {cur + 1} / {changes.length}
              <Action
                n="right2"
                label="Next change"
                disabled={cur === changes.length - 1}
                onClick={() => selectChange({ draft: d, idx: cur + 1 })}
              />
            </div>
          </div>
          <div className="compare box">
            <div className="old">
              <b>Original</b>
              <p>{change.before || 'No text yet'}</p>
            </div>
            <div className="new">
              <div className="row between">
                <b>
                  <StudioIcon n="spark" />
                  Suggested version
                </b>
                <Action
                  n="pencil"
                  label="Edit suggestion"
                  onClick={() => {
                    setText(resultText);
                    setModal('suggest');
                  }}
                />
              </div>
              {canPick ? (
                <>
                  {lines.map((l, i) => (
                    <label className="lineaction" key={i}>
                      <input type="checkbox" checked={!lineFlags[i]} onChange={() => flip(i)} />
                      {clean(lineFlags[i] ? l.before : l.after)}
                    </label>
                  ))}
                  <small>Uncheck a line to keep its original wording.</small>
                </>
              ) : (
                <p>{resultText}</p>
              )}
            </div>
            <div className="decision">
              <Action c="outline" onClick={() => resolve(false)}>
                Keep original
              </Action>
              <Action n="check" c="primary" onClick={() => resolve(true)}>
                Use suggestion
              </Action>
            </div>
          </div>
          <p className="hint">{change.why}</p>
          <div className="row between listhead">
            <h3>All changes</h3>
            <Action
              c="text"
              onClick={() => {
                edit({ ...d }, { dec: Object.fromEntries(changes.map((c) => [c.id, dec[c.id] || 'Used'])) });
                switchTo(1);
                setNotice('All remaining suggestions accepted.');
              }}
            >
              Accept remaining
            </Action>
          </div>
          <div className="box list">
            {changes.map((x, i) => (
              <Action
                key={i}
                n={icons[x.id.startsWith('job') ? 'jobs' : x.id]}
                end={dec[x.id] ? 'check' : 'right2'}
                c={cur === i ? 'active' : ''}
                onClick={() => {
                  selectChange({ draft: d, idx: i });
                  scroll();
                }}
              >
                {x.label}
                <small>{dec[x.id] || ''}</small>
              </Action>
            ))}
          </div>
        </>
      ) : (
        <p>Your original wording is ready. Edit any section or download your PDF.</p>
      )}
      <Action c="soft wide" n="shield" onClick={() => setModal('checks')}>
        Check my resume
      </Action>
    </>
  );

  return (
    <>
      <div className="topbar">
        <div className="wrap">
          <Action n="left" label="Builder home" onClick={home} />
          <Action
            end="pencil"
            c="filename"
            onClick={() => {
              setText(d.title);
              setModal('rename');
            }}
          >
            <span>{d.title}</span>
          </Action>
          <small className="status">{status}</small>
          <div className="righttools">
            {saveOrUndo}
            <Action c="extras" label="More options" n="more" onClick={more} />
            {!finished && dl}
          </div>
        </div>
      </div>
      <section className={'wrap studio ' + (mobile ? 'showpreview' : '')}>
        <section className="left" ref={left}>
          {finished ? (
            readyView
          ) : (
            <>
              <Action n="left" c="text backResult" onClick={() => switchTo(4)}>
                My resume
              </Action>
              <div className="intro">
                <h1>
                  {tab === 0 ? (
                    <>
                      Review your <em>draft</em>
                    </>
                  ) : tab === 1 ? (
                    <>
                      Edit your <em>resume</em>
                    </>
                  ) : tab === 2 ? (
                    <>
                      Make it <em>yours</em>
                    </>
                  ) : (
                    <>
                      Check the <em>fit</em>
                    </>
                  )}
                </h1>
                <p>
                  {tab === 0
                    ? changes.length
                      ? changes.length + ' suggested changes · ' + done + ' reviewed'
                      : 'Your draft is ready'
                    : tab === 1
                      ? 'Changes appear in your preview as you type.'
                      : tab === 2
                        ? 'Adjust your template and page layout.'
                        : 'Compare your draft with a job description.'}
                </p>
              </div>
            </>
          )}
          {continueLetter && (
            <Action c="soft" n="doc" end="right" onClick={continueLetter}>
              Continue to cover letter
            </Action>
          )}
          {!finished && (
            <div className="tabs">
              {actions.map((t, i) => (
                <Action
                  key={t}
                  n={['checklist', 'pencil', 'grid', 'target'][i]}
                  aria-pressed={tab === i}
                  c={tab === i ? 'on' : ''}
                  onClick={() => switchTo(i)}
                >
                  {t}
                </Action>
              ))}
            </div>
          )}
          {tab < 2 && (d.summary.trim() || d.projects.trim() || d.jobs.some((j) => j.lines.trim())) && (
            <div className="polishEntry">{polishButton}</div>
          )}
          {renderError && (
            <p className="error" role="alert">
              {renderError}
            </p>
          )}
          {tip && (
            <div className="quote">
              {tip}
              <Action c="text" onClick={hideTip}>
                Dismiss
              </Action>
            </div>
          )}
          {recheck && (
            <Action c="text" onClick={recheck} disabled={!canDownload}>
              Recheck against original scan
            </Action>
          )}
          {[reviewView, details, options, compare][tab]}
        </section>
        {preview}
      </section>
      <div className="mobilebar">
        <Action c="outline" n={mobile ? 'pencil' : 'eye'} onClick={togglePreview}>
          {mobile ? (finished ? 'Back' : 'Back to edit') : 'Preview'}
        </Action>
        {dl}
      </div>
      {scope && (
        <Polish
          d={d}
          engine={engine}
          tools={polish}
          answers={scope === 'all' && !beforeAI && !detached ? report?.answers : undefined}
          material={scope === 'all' && !beforeAI && report ? originalMaterial(d, report, dec, detached) : d}
          posting={job}
          scope={scope}
          stage={report?.stage || detectStage(d)}
          focus={
            job
              ? supportedFocus(
                  d,
                  job,
                  (doc.skills || []).filter((x) => x.state === 'supported').map((x) => x.term),
                )
              : []
          }
          close={stopPolish}
          apply={(next) => {
            const marks = { ...dec },
              flags = { ...restore };
            for (const item of changes)
              if (valueOf(next, item.id) !== valueOf(d, item.id)) {
                marks[item.id] = 'Edited';
                delete flags[item.id];
              }
            records.set(next, {
              beforeAI: scope === 'all' ? d : beforeAI,
              cur,
              dec: marks,
              restore: flags,
              detached,
            });
            commit(next);
            stopPolish();
            if (scope === 'all') {
              switchTo(4);
              setNotice('');
              return;
            }
            switchTo(
              1,
              next.summary !== d.summary
                ? 'summary'
                : next.jobs.some((j, i) => j.lines !== d.jobs[i]?.lines)
                  ? 'jobs'
                  : 'projects',
            );
            setNotice('Selected changes applied. Use Undo to restore your draft.');
          }}
        />
      )}
      {modal && (
        <Modal
          big={['full', 'versions', 'templates'].includes(modal)}
          close={close}
          title={
            (
              {
                versions: 'Compare versions',
                full: 'Resume preview',
                suggest: 'Edit suggestion',
                rename: 'Rename draft',
                checks: 'Resume check',
                templates: 'Choose a template',
                rewrite: 'Improve wording',
                premium: 'Preview template',
              } as Record<string, string>
            )[modal]
          }
        >
          {modal === 'versions' && beforeAI && (
            <>
              <div className="switch versionSwitch">
                {(['changes', 'earlier', 'current'] as const).map((mode, i) => (
                  <Action
                    key={mode}
                    aria-pressed={comparison === mode}
                    c={comparison === mode ? 'selected' : ''}
                    onClick={() => setComparison(mode)}
                  >
                    {['Changes', 'Previous draft', 'Current resume'][i]}
                  </Action>
                ))}
              </div>
              {comparison === 'changes' ? (
                <div className="versionDiff">
                  {!differences.length && <p>No text changes to show. Use the previews to compare the layout.</p>}
                  {differences.map((item) => (
                    <section key={item.label}>
                      <h3>{item.label}</h3>
                      <div>
                        <div>
                          <b>Previous draft</b>
                          <p>{item.before || 'Not included'}</p>
                        </div>
                        <div>
                          <b>Current resume</b>
                          <p>
                            {item.after
                              ? newPhrases(item.before, item.after).map(({ value, newWord }, i) =>
                                  newWord ? <mark key={i}>{value}</mark> : value,
                                )
                              : 'Not included'}
                          </p>
                        </div>
                      </div>
                    </section>
                  ))}
                </div>
              ) : comparison === 'earlier' ? (
                <Earlier draft={beforeAI} engine={engine} />
              ) : (
                <Preview mini doc={doc} />
              )}
              <div className="row between finishLinks">
                <Action c="text" onClick={restoreEarlier}>
                  Restore previous draft
                </Action>
                <Action c="primary" onClick={close}>
                  Keep current
                </Action>
              </div>
            </>
          )}
          {modal === 'full' && (
            <>
              {preview}
              <div className="row between">
                <Action c="text" onClick={close}>
                  Back to editor
                </Action>
                {dl}
              </div>
            </>
          )}

          {modal === 'suggest' && change && (
            <>
              <Field title={change.label} rows={10} v={alt} put={setText} />
              <Action
                c="primary"
                onClick={() => {
                  const flags = { ...restore };
                  delete flags[change.id];
                  edit(put(change.id, alt), { dec: { ...dec, [change.id]: 'Edited' }, restore: flags });
                  close();
                }}
              >
                Apply wording
              </Action>
            </>
          )}
          {modal === 'rename' && (
            <>
              <Field title="Draft name" maxLength={100} v={alt} put={setText} />
              <Action
                c="primary"
                disabled={!alt.trim()}
                onClick={() => {
                  update('title', alt.trim());
                  close();
                }}
              >
                Rename
              </Action>
            </>
          )}
          {modal === 'checks' && (
            <>
              <h1>
                {doc.score ?? (check || renderError ? 'Unavailable' : '…')}
                <small> / 100</small>
              </h1>
              <p>Resume structure · Based on the text in your PDF.</p>
              {doc.breakdown && (
                <div className="checkList">
                  {doc.breakdown.map((row) => (
                    <div className={row.points < row.max ? 'incomplete' : ''} key={row.key}>
                      <span>
                        {{
                          contact: 'Contact information',
                          work: 'Experience or projects',
                          dates: 'Dates',
                          actions: 'Specific actions',
                          context: 'Purpose or outcome',
                          distinct: 'Distinct contributions',
                        }[row.key] || row.key}
                      </span>
                      <b>
                        {row.points} / {row.max}
                      </b>
                    </div>
                  ))}
                </div>
              )}
              {doc.suggestions?.map(({ text, tip }, i) => (
                <div className="quote checkAdvice" key={i}>
                  {text && <strong>{text}</strong>}
                  <p>{tip}</p>
                </div>
              ))}
              {issues
                .filter((x) => !doc.suggestions?.some((row) => row.tip === x))
                .map((x) => (
                  <p className="quote" key={x}>
                    {x}
                  </p>
                ))}
              {doc.score === 100 && !issues.length && (
                <p>All six structure checks passed. Check your fit for the job separately.</p>
              )}
              <div className="checkActions">
                {doc.score !== undefined && doc.score < 100 && (
                  <Action
                    c="outline"
                    onClick={() => {
                      close();
                      switchTo(1);
                    }}
                  >
                    Edit resume
                  </Action>
                )}
                <Action
                  c="primary"
                  end="right"
                  onClick={() => {
                    close();
                    switchTo(3);
                  }}
                >
                  {job.trim() ? 'View job match' : 'Compare with a job'}
                </Action>
              </div>
            </>
          )}

          {modal === 'templates' && (
            <>
              <p>Preview a layout. Your content stays intact.</p>
              <div className="tiles gallery">
                {themes.map((t) => (
                  <Tile
                    item={t}
                    engine={engine}
                    key={t.key}
                    active={active === t.key}
                    onClick={() => choose(t.key)}
                  />
                ))}
              </div>
            </>
          )}
          {modal === 'premium' && (
            <Premium
              d={d}
              engine={engine}
              k={chosenTheme}
              back={() => setModal('templates')}
              pro={() => {
                close();
                if (isResumeTemplate(chosenTheme)) premium(chosenTheme);
              }}
            />
          )}
          {modal === 'rewrite' && (
            <Rewrite
              d={d}
              area={area}
              job={job}
              stage={report?.stage || detectStage(d)}
              use={(v) => {
                update(area, v);
                close();
                setNotice('Wording updated. You can undo this change.');
              }}
              polish={() => {
                if (area !== 'other') launch(area);
              }}
              pro={
                polish.writer
                  ? () => {
                      close();
                      ai(area);
                    }
                  : undefined
              }
            />
          )}
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
function Rewrite({
  d,
  area,
  job,
  stage,
  use,
  polish,
  pro,
}: {
  d: Draft;
  area: 'summary' | 'jobs' | 'projects' | 'other';
  job: string;
  stage: Stage;
  use: (value: string | Draft['jobs']) => void;
  polish: () => void;
  pro?: () => void;
}) {
  const [style, choose] = useState<Level>('Balanced');
  const out = useMemo(() => {
    try {
      return generate(d, d.role, job, stage, {}, noSignals, undefined, style);
    } catch {
      return null;
    }
  }, [d, style, stage, job]);
  const [option, set] = useState(0),
    text = (x: string | Draft['jobs']) => (Array.isArray(x) ? x.map((j) => j.lines).join('\n\n') : x);
  if (!out) return <p>Check your text length and add a work or project example first.</p>;
  const proposed = area === 'summary' ? out.review.summaries[option] || out.d.summary : out.d[area];
  const same = text(proposed) === text(d[area]);
  return (
    <>
      <div className="switch">
        {['Balanced', 'Advanced'].map((s) => (
          <Action
            key={s}
            c={style === s ? 'selected' : ''}
            onClick={() => {
              choose(s as Level);
              set(0);
            }}
          >
            {s}
          </Action>
        ))}
      </div>
      <div className="new">
        <b>{same ? 'Current wording' : 'Suggested wording'}</b>
        <p>{text(proposed)}</p>
      </div>
      {same && <p>Add a specific result or method to give the editor more detail.</p>}
      {area === 'summary' && out.review.summaries.length > 1 && (
        <Action n="undo" c="text" onClick={() => set((option + 1) % out.review.summaries.length)}>
          Try another version
        </Action>
      )}
      <Action c="primary wide" disabled={same} onClick={() => use(proposed)}>
        Apply suggestion
      </Action>
      {area !== 'other' && (
        <>
          <Action c="text" n="spark" onClick={polish}>
            Polish selected sections with AI
          </Action>
          {pro && (
            <Action c="text" onClick={pro}>
              Polish one line with AI
            </Action>
          )}
        </>
      )}
    </>
  );
}
function Earlier({ draft, engine }: { draft: Draft; engine: Engine }) {
  const doc = usePaper(draft, engine);
  return <Preview mini doc={doc} />;
}
