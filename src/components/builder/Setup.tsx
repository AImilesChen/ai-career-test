import { useState, useMemo, useEffect } from 'react';
import { type Draft, plain, position, readDraft, parseResume } from '@/lib/builder-model';
import { strategy, stages, stageAdvice, type Stage } from '@/lib/builder-strategy';
import { type Notes, note } from '@/lib/builder-coach';
import { detailProblem, issue, interview, useful, placeholder, answered } from '@/lib/builder-interview';
import { RoleSearch } from './RoleSearch';
import { noSignals } from '@/lib/builder-guide';
import { generate, type Generated } from '@/lib/builder-studio';
import catalog from '@/lib/occupation-index.json';
import { type Engine } from './local';
import { Action, Setting, Field, Preview, usePaper, Modal } from './StudioControls';
import { StartPanel } from './StartPanel';
import { ResumeChoices } from './ResumeChoices';
import { Work } from './Work';
type Props = {
  initial: Draft;
  text?: string;
  columns?: boolean;
  posting: string;
  engine: Engine;
  target?: string;
  stage?: Stage;
  occupation?: string;
  created: boolean;
  onPending?: (pending: boolean) => void;
  back: () => void;
  pick?: () => void;
  finish: (data: Generated, jd: string, raw?: string) => void;
};
export function Setup({
  initial,
  text,
  columns,
  posting,
  engine,
  target,
  stage: chosen,
  occupation,
  created,
  onPending,
  back,
  pick,
  finish,
}: Props) {
  const [step, go] = useState(created ? 'new' : text !== undefined ? 'text' : 'goal');
  const [raw, setText] = useState(text || '');
  const [base, setBase] = useState(initial);
  const [role, setRole] = useState(target || initial.role);
  const [jd, setPosting] = useState(posting);
  const [stage, setStage] = useState<Stage>(chosen || strategy(initial, role, jd, noSignals, catalog).stage);
  const [override, setOccupation] = useState<string | undefined>(occupation);
  const [responses, answer] = useState<Notes>({});
  const [sig, signals] = useState(noSignals);
  const [index, setIndex] = useState(0),
    [mode, setMode] = useState('work'),
    [preview, showPreview] = useState(false),
    [more, setMore] = useState(false),
    [manualStage, chooseStage] = useState(false);
  const [pending, setPending] = useState(false),
    [error, setError] = useState('');

  const plan = useMemo(
    () => strategy(base, role, jd, sig, catalog, stage, override),
    [base, role, jd, sig, stage, override],
  );
  const prompts = useMemo(() => (step === 'focus' ? interview(base, sig, plan) : []), [step, base, sig, plan]);
  // Answers follow their source line, never a different job occupying its old row.
  const sources = useMemo(() => {
    let project = '';
    const projects: string[] = [];
    for (const v of base.projects.split('\n')) {
      if (v.trim() && !/^\s*[•*-]/.test(v)) project = v;
      projects.push(project);
    }
    return Object.fromEntries(
      prompts.map(({ entry: f, key }) => [
        key,
        JSON.stringify([key, f.origin, f.text, f.area === 'projects' ? projects[f.row] : base.jobs[f.index]?.dates]),
      ]),
    );
  }, [prompts, base]);
  const notes: Notes = useMemo(
    () => Object.fromEntries(prompts.map((p) => [p.key, responses[sources[p.key]] || ''])),
    [sources, responses, prompts],
  );
  const active = prompts.filter((p) => !answered(p, notes));
  const qs = more ? active : active.slice(0, 5);
  const q = qs[index] || qs[0];
  const blank = step === 'new' && !plain(base).trim();
  const showing = useMemo(() => (step === 'new' ? base : { ...base, role }), [base, role, step]);
  const input = useMemo(
    () =>
      created ? { ...base, role: role.trim(), title: (base.name.trim() + ' · ' + role.trim()).slice(0, 100) } : base,
    [created, base, role],
  );
  const [draftPreview, setDraftPreview] = useState<{ input: Draft; notes: Notes; draft: Draft }>();
  useEffect(() => {
    if (step !== 'focus' || Object.values(notes).some((n) => note(n) && !useful(n))) return;
    const timer = setTimeout(() => {
      try {
        const { d } = generate(input, role.trim(), jd, stage, notes, sig, override, 'Balanced');
        setDraftPreview({ draft: d, notes, input });
      } catch {
        /* Keep the unmodified preview until the user corrects the draft. */
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [step, input, notes, role, jd, stage, sig, override]);
  const previewDraft =
    step === 'focus' && draftPreview?.input === input && draftPreview.notes === notes ? draftPreview.draft : showing;
  function nextQuestion(n: number) {
    if (n > index && q && note(notes[q.key]) && !useful(notes[q.key]))
      return setError('Describe one specific action or result, or clear this answer to skip.');
    setError('');
    setIndex(n);
  }
  const pendingAnswers =
    (created && !!plain(base).trim()) ||
    (raw.trim() !== (text || '').trim() && !!raw.trim()) ||
    jd.trim() !== posting.trim() ||
    (step !== 'new' && role.trim() !== (target || initial.role).trim()) ||
    Object.values(responses).some((answer) => !!answer.trim());
  useEffect(() => {
    onPending?.(pendingAnswers);
    return () => onPending?.(false);
  }, [onPending, pendingAnswers]);
  function move(s: string) {
    setError('');
    go(s);
    setIndex(0);
    setMore(false);
    showPreview(false);
    window.scrollTo(0, 0);
  }
  function previous() {
    if (step === 'focus') return move('goal');
    if (step === 'goal' && created) return move('new');
    if (step === 'goal' && text !== undefined) return move('text');
    back();
  }
  function prepare(next: Draft) {
    try {
      const parsed = readDraft(next);
      const invalid = issue(parsed, created);
      if (invalid) {
        if (created && mode === 'project' && /title and company|dates|action and what|work example/.test(invalid))
          setMode('work');
        if (created && /Below the project|project example below/.test(invalid)) setMode('project');
        const detail = created && detailProblem(parsed, true);
        if (detail && detail.message === invalid) {
          const selector = detail.field === 'dates'
            ? '[data-role-dates="' + detail.role + '"] input'
            : '[data-key="' + detail.field + '"]';
          requestAnimationFrame(() => document.querySelector<HTMLElement>('.resumeStudio ' + selector)?.focus());
        }
        return setError(invalid);
      }
      setBase(parsed);
      setRole(
        role || target || parsed.role || (mode === 'transition' ? '' : parsed.jobs.find((j) => j.title)?.title || ''),
      );
      if (!manualStage)
        setStage(
          mode === 'transition'
            ? 'transition'
            : mode === 'project'
              ? 'student'
              : strategy(parsed, target || role || parsed.role, jd, noSignals, catalog).stage,
        );
      move('goal');
    } catch {
      setError('Check the document length and number of roles. Use up to 24,000 characters and 50 roles.');
    }
  }
  async function advance() {
    if (pending) return;
    if (step === 'text') {
      if (!raw.trim() || raw.length > 24000) return setError('Paste up to 24,000 characters.');
      return prepare({ ...parseResume(raw), theme: initial.theme, layout: initial.layout });
    }
    if (step === 'new') {
      if (!base.name.trim() || !(base.jobs.some((j) => j.lines.trim()) || base.projects.trim()))
        return setError('Add your name and one work or project example.');
      const bullet = (v: string) => (!v.trim() || /^\s*(?:[•*-]|\d+[.)])\s/.test(v) ? v : '• ' + v.trim());
      const jobs = base.jobs.map((j) => ({ ...j, lines: j.lines.split('\n').map(bullet).join('\n') }));
      const projects = base.projects
        .split(/\n\s*\n/)
        .map((block) =>
          block
            .trim()
            .split('\n')
            .map((v, i) =>
              i === 0 || (/^(?:\w{3,10}\s+)?(?:\d{4}|[A-Za-z]+\s*[-–]\s*\w+\s+\d{4})/i.test(v) && i === 1)
                ? v
                : bullet(v),
            )
            .join('\n'),
        )
        .join('\n\n');
      return prepare({ ...base, jobs, projects, title: (base.name.trim() + ' · Resume').slice(0, 100) });
    }
    if (!role.trim() || placeholder(role)) return setError('Enter a target role to continue.');
    if (step === 'goal') {
      if (placeholder(jd)) return setError('Paste a job posting or leave the description blank.');
      setPending(true);
      try {
        const out = await engine.run({ type: 'guide', text: plain(base), job: jd });
        if (!('signals' in out)) throw Error();
        signals(out.signals);
        move('focus');
      } catch {
        setError('Could not read these details. Try a shorter description.');
      } finally {
        setPending(false);
      }
      return;
    }
    try {
      const invalid = active.findIndex((p) => note(notes[p.key]) && !useful(notes[p.key]));
      if (invalid >= 0) {
        if (invalid >= 5) setMore(true);
        setIndex(invalid);
        return setError('Describe one specific action or result, or clear this answer to skip.');
      }

      finish(generate(input, role.trim(), jd, stage, notes, sig, override, 'Balanced'), jd, raw);
    } catch {
      setError('Check your text length and the details you added.');
    }
  }
  const bf = (
    k: 'name' | 'contact' | 'projects',
    title: string,
    rows?: number,
    placeholder?: string,
  ) => (
    <Field title={title} v={base[k]} rows={rows} placeholder={placeholder} put={(v) => setBase({ ...base, [k]: v })} />
  );
  const steps = ['Details', 'Target role', 'Strengths', 'Review'];
  const progress = step === 'new' || step === 'text' ? 0 : step === 'goal' ? 1 : 2;
  const jdField = (
    <Field
      title="Job description (optional)"
      rows={6}
      maxLength={12000}
      v={jd}
      put={setPosting}
      placeholder="Paste a job posting for a more focused draft."
    />
  );

  if (step === 'text')
    return (
      <>
        <StartPanel />
        <Modal title="Check your resume text" close={back}>
          <p>
            {columns
              ? 'Columns were detected. Verify the reading order.'
              : 'Check the reading order before continuing.'}
          </p>
          <Field
            title="Resume text"
            rows={12}
            v={raw}
            put={(v) => {
              setText(v);
              setError('');
            }}
            placeholder="Paste your resume here…"
          />
          <div className="row between">
            {pick && (
              <Action c="text" n="upload" onClick={pick}>
                Choose file
              </Action>
            )}
            <Action c="primary" end="right" disabled={!raw.trim()} onClick={advance}>
              Continue
            </Action>
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </Modal>
      </>
    );
  const intro =
    step === 'new' ? (
      <>
        <h1>
          Tell us about <em>yourself</em>
        </h1>
        <p>Build and download your resume for free.</p>
        <div className="pair">
          {bf('name', 'Full name')}
          {bf('contact', 'Email or phone')}
        </div>
        <div className="switch">
          {['work', 'project', 'transition'].map((k) => (
            <Action
              key={k}
              c={k === mode ? 'selected' : ''}
              aria-pressed={k === mode}
              onClick={() => {
                setMode(k);
                chooseStage(false);
              }}
            >
              {k === 'work' ? 'Work experience' : k === 'project' ? 'Project or coursework' : 'Career change'}
            </Action>
          ))}
        </div>
        {mode === 'transition' && (
          <p>Start with your previous role. Include work that carries over to your next one.</p>
        )}
        {mode !== 'project' ? (
          <>
            {base.jobs.map((j, i) => (
              <Work
                key={i}
                j={j}
                i={i}
                initial
                jobs={base.jobs}
                change={(jobs) => {
                  setError('');
                  setBase({ ...base, jobs });
                }}
              />
            ))}
            <Action
              c="text"
              n="plus"
              disabled={base.jobs.length >= 50}
              onClick={() => setBase({ ...base, jobs: base.jobs.concat(position()) })}
            >
              Add a role
            </Action>
          </>
        ) : (
          bf(
            'projects',
            'Project name and your work',
            6,
            'Write a title, then describe what you did on separate lines.',
          )
        )}
        {(['skills', 'education'] as const).map((field) => (
          <ResumeChoices
            key={field}
            field={field}
            value={base[field]}
            role={base.jobs.find((job) => job.title.trim())?.title || role}
            change={(value) => {
              setError('');
              setBase({ ...base, [field]: value });
            }}
          />
        ))}
      </>
    ) : step === 'goal' ? (
      <>
        <h1>
          What role are you <em>targeting?</em>
        </h1>
        <p>We’ll use this to choose which experience to highlight.</p>
        <RoleSearch
          value={role}
          change={(title, code) => {
            setRole(title);
            setOccupation(code);
          }}
        />
        <Setting
          title="Career stage"
          opts={stages}
          v={stage}
          put={(v) => {
            setStage(v as Stage);
            chooseStage(true);
          }}
        />
        {jdField}
      </>
    ) : (
      <>
        <h1>
          Bring out your <em>strengths</em>
        </h1>
        <p>{stageAdvice[stage]}</p>
        {q ? (
          <>
            <div className="row between">
              <b>{q.entry.label}</b>
              <span aria-live="polite">
                {index + 1} of {qs.length} · Optional
              </span>
            </div>
            <div className="quote">
              <small>{q.entry.origin}</small>
              {q.entry.text}
            </div>
            <Field
              title={q.ask}
              rows={4}
              maxLength={500}
              v={notes[q.key]}
              put={(v) => {
                setError('');
                answer({ ...responses, [sources[q.key]]: v });
              }}
              placeholder={q.hint}
            />
            <div className="row between followup">
              {index > 0 && (
                <Action c="text" label="Previous question" n="left2" onClick={() => nextQuestion(index - 1)}>
                  Previous
                </Action>
              )}
              {index + 1 < qs.length ? (
                <Action c="text" label="Next question" end="right2" onClick={() => nextQuestion(index + 1)}>
                  {note(notes[q.key]) ? 'Next question' : 'Skip question'}
                </Action>
              ) : active.length > qs.length ? (
                <Action
                  c="text"
                  end="right2"
                  onClick={() => {
                    setMore(true);
                    nextQuestion(index + 1);
                  }}
                >
                  More examples
                </Action>
              ) : (
                <span>Ready to review</span>
              )}
            </div>
          </>
        ) : (
          <p>You can add more detail in the editor.</p>
        )}
      </>
    );

  return (
    <>
      <div className="steps">
        {steps.map((s, i) => (
          <span key={s} className={i <= progress ? 'past' : ''}>
            <b>{i < progress ? '✓' : i + 1}</b>
            {s}
          </span>
        ))}
      </div>
      <section className="flow wrap">
        <div className="form box" onChangeCapture={() => setError('')}>
          {intro}{' '}
          {!blank && (
            <Action c="phonePeek text" n="eye" onClick={() => showPreview(true)}>
              Preview resume
            </Action>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row between flowfoot">
            <Action n="left" disabled={pending} onClick={previous}>
              Back
            </Action>
            <Action c="primary" end="right" disabled={pending} onClick={advance}>
              {pending ? 'Checking…' : step === 'focus' ? 'Generate my free resume' : 'Continue'}
            </Action>
          </div>
        </div>
        {blank ? (
          <aside className="emptyDraft">
            <b>Live preview</b>
            <div>
              <p>Your resume will appear here as you type.</p>
            </div>
          </aside>
        ) : (
          <DraftPreview draft={previewDraft} engine={engine} expanded={preview} show={showPreview} />
        )}
      </section>
    </>
  );
}

function DraftPreview({
  draft,
  engine,
  expanded,
  show,
}: {
  draft: Draft;
  engine: Engine;
  expanded: boolean;
  show: (open: boolean) => void;
}) {
  const [zoom, setZoom] = useState(100);
  const [expandedZoom, setExpandedZoom] = useState(100);
  const doc = usePaper(draft, engine, true);
  return (
    <>
      <aside>
        <Preview doc={doc} zoom={zoom} onZoom={setZoom} expand={() => show(true)} />
      </aside>
      {expanded && (
        <Modal big title="Draft preview" close={() => show(false)}>
          <Preview doc={doc} zoom={expandedZoom} onZoom={setExpandedZoom} />
        </Modal>
      )}
    </>
  );
}
