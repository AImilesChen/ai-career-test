import { useState, useMemo, useEffect } from 'react';
import { type Draft, plain, position, readDraft, parseResume } from '@/lib/builder-model';
import { strategy, stages, stageAdvice, type Stage } from '@/lib/builder-strategy';
import { type Notes, note } from '@/lib/builder-coach';
import {
  expandTasks,
  taskOptions,
  workProblem,
  validationProblem,
  type InputProblem,
  interview,
  useful,
  placeholder,
  answered,
} from '@/lib/builder-interview';
import { RoleSearch } from './RoleSearch';
import { PostingField } from './PostingField';
import { noSignals } from '@/lib/builder-guide';
import { generate, type Generated } from '@/lib/builder-studio';
import catalog from '@/lib/occupation-index.json';
import { type Engine } from './local';
import { Action, Setting, Field, Preview, usePaper, Modal } from './StudioControls';
import { StartPanel } from './StartPanel';
import { ResumeChoices } from './ResumeChoices';
import { Work, TaskPicks } from './Work';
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
    [error, setMessage] = useState('');
  type FieldProblem = { field: InputProblem['field'] | 'role' | 'jd'; role?: number; message: string };
  const [invalidField, setField] = useState<FieldProblem>();
  function setError(message: string) {
    setField(undefined);
    setMessage(message);
  }
  function flagField(problem: FieldProblem) {
    setMessage('');
    showWorkError(undefined);
    setField(problem);
    if (problem.role !== undefined && mode === 'project') setMode('work');
    if (problem.field === 'projects') setMode('project');
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>('.resumeStudio .form [aria-invalid="true"]');
      field?.focus({ preventScroll: true });
      field?.scrollIntoView?.({ block: 'center' });
    });
  }
  const inline = (key: FieldProblem['field']) => (invalidField?.field === key ? invalidField.message : undefined);

  const [workError, showWorkError] = useState<{ index: number; row: number; message: string }>();
  function flagWork(index: number, message: string, row = 0) {
    if (mode === 'project') setMode('work');
    setError('');
    showWorkError({ index, row, message });
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLTextAreaElement>(
        '.resumeStudio [data-key="position-' + index + '"]',
      );
      field?.focus({ preventScroll: true });
      if (field) {
        const lines = field.value.split('\n');
        const start = lines.slice(0, row).reduce((offset, line) => offset + line.length + 1, 0);
        field.setSelectionRange(start, start + (lines[row]?.length || 0));
      }
      field?.scrollIntoView?.({ block: 'center' });
    });
  }
  const plan = useMemo(
    () => strategy(base, role, jd, sig, catalog, stage, override),
    [base, role, jd, sig, stage, override],
  );
  const prompts = useMemo(
    () => (step === 'focus' ? interview(base, sig, plan, created) : []),
    [step, base, sig, plan, created],
  );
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
        JSON.stringify([
          key,
          f.origin,
          f.text,
          f.area === 'projects' ? projects[f.row] : base.jobs[f.index]?.dates,
        ]),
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
      created
        ? {
            ...expandTasks(base, prompts, notes),
            role: role.trim(),
            title: (base.name.trim() + ' · ' + role.trim()).slice(0, 100),
          }
        : base,
    [created, base, role, prompts, notes],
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
    step === 'focus' && draftPreview?.input === input && draftPreview.notes === notes
      ? draftPreview.draft
      : showing;
  const answerError = 'Describe one specific action or result, or clear this answer to skip.';
  const taskError = q?.kind === 'task' && error === answerError;
  function flagAnswer() {
    setError(answerError);
    requestAnimationFrame(() =>
      document.querySelector<HTMLTextAreaElement>('.resumeStudio [data-key="task-answer"]')?.focus(),
    );
  }
  function nextQuestion(n: number) {
    if (n > index && q && note(notes[q.key]) && !useful(notes[q.key])) return flagAnswer();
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
      const invalid = validationProblem(parsed, created);
      if (invalid) {
        if (!created || invalid.field === 'other') return setError(invalid.message);
        if (invalid.field === 'lines') {
          const bad = workProblem(parsed);
          if (bad)
            return flagWork(
              bad.index,
              'Line ' + (bad.row + 1) + ' needs a task or keyword. Replace it or delete the line.',
              bad.row,
            );
          return flagWork(0, invalid.message);
        }
        return flagField(invalid);
      }
      setBase(parsed);
      setRole(
        role ||
          target ||
          parsed.role ||
          (mode === 'transition' ? '' : parsed.jobs.find((j) => j.title)?.title || ''),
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
      if (!base.name.trim()) return flagField({ field: 'name', message: 'Enter your name.' });
      if (!base.jobs.some((j) => j.lines.trim()) && !base.projects.trim()) {
        if (mode === 'project')
          return flagField({
            field: 'projects',
            message: 'Enter a project title and describe one task on the next line.',
          });
        return flagWork(0, 'Enter one task or keyword, such as “sales”, to continue.');
      }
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
    if (!role.trim() || placeholder(role))
      return flagField({ field: 'role', message: 'Enter a target role to continue.' });
    if (step === 'goal') {
      if (placeholder(jd))
        return flagField({ field: 'jd', message: 'Paste a job posting or leave the description blank.' });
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
        return flagAnswer();
      }

      finish(generate(input, role.trim(), jd, stage, notes, sig, override, 'Balanced'), jd, raw);
    } catch {
      setError('Check your text length and the details you added.');
    }
  }
  const bf = (k: 'name' | 'contact' | 'projects', title: string, rows?: number, placeholder?: string) => (
    <Field
      error={inline(k)}
      title={title}
      v={base[k]}
      rows={rows}
      placeholder={placeholder}
      put={(v) => setBase({ ...base, [k]: v })}
    />
  );
  const steps = ['Details', 'Target role', 'Strengths', 'Review'];
  const progress = step === 'new' || step === 'text' ? 0 : step === 'goal' ? 1 : 2;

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
            error={error}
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
        </Modal>
      </>
    );
  const intro =
    step === 'new' ? (
      <>
        <h1>
          Tell us about <em>yourself</em>
        </h1>
        <p>Start with a job or project. Download your PDF for free.</p>
        <div className="pair personalPair">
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
                setError('');
                showWorkError(undefined);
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
                fieldError={invalidField?.role === i ? invalidField : undefined}
                problem={workError?.index === i ? workError : undefined}
                jobs={base.jobs}
                change={(jobs) => {
                  setError('');
                  if (workError && jobs[workError.index]?.lines !== base.jobs[workError.index]?.lines)
                    showWorkError(undefined);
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
        <div className="qualifications">
          {(['skills', 'education'] as const).map((field) => (
            <ResumeChoices
              key={field}
              field={field}
              error={inline(field)}
              value={base[field]}
              role={base.jobs.find((job) => job.title.trim())?.title || role}
              change={(value) => {
                setError('');
                setBase({ ...base, [field]: value });
              }}
            />
          ))}
        </div>
      </>
    ) : step === 'goal' ? (
      <>
        <div className="row between goalHeading">
          <h1>
            Your target <em>role</em>
          </h1>
          <Action c="phonePeek round" n="eye" label="Preview resume" onClick={() => showPreview(true)} />
        </div>
        <p>We use the posting to highlight relevant experience. It stays off your PDF.</p>
        <div className="targetPair">
          <RoleSearch
            value={role}
            error={inline('role')}
            change={(title, code) => {
              setError('');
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
        </div>
        <PostingField optional value={jd} change={setPosting} error={inline('jd')} />
      </>
    ) : (
      <>
        <h1>
          Bring out your <em>strengths</em>
        </h1>
        <p>{q?.kind === 'task' ? 'Turn a keyword into a sentence for your resume.' : stageAdvice[stage]}</p>
        {q ? (
          <>
            <div className="row between">
              <b>{q.kind === 'task' ? 'Add a task' : q.entry.label}</b>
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
              rows={q.kind === 'task' ? 3 : 6}
              data-key="task-answer"
              error={
                taskError
                  ? `Describe one task in a sentence. Clear your answer to keep “${q.entry.text}”.`
                  : error === answerError
                    ? error
                    : undefined
              }
              maxLength={500}
              v={notes[q.key]}
              put={(v) => {
                setError('');
                answer({ ...responses, [sources[q.key]]: v });
              }}
              placeholder={
                q.kind === 'task' ? 'Describe one task or leave blank to keep “' + q.entry.text + '”.' : q.hint
              }
            />
            {q.kind === 'task' && (
              <>
                {(!notes[q.key] || taskError) && (
                  <TaskPicks
                    choices={taskOptions(base.jobs[q.entry.index].title, q.entry.text).choices}
                    value=""
                    choose={(task) => {
                      setError('');
                      answer({ ...responses, [sources[q.key]]: task });
                    }}
                  />
                )}
              </>
            )}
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
              ) : null}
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
          <span key={s} aria-current={i === progress ? 'step' : undefined} className={i <= progress ? 'past' : ''}>
            <b>{i < progress ? '✓' : i + 1}</b>
            {s}
          </span>
        ))}
      </div>
      <section className={'flow wrap step-' + step}>
        <div className="form box" onChangeCapture={() => setError('')}>
          {intro}{' '}
          {!blank && step !== 'goal' && (
            <Action c="phonePeek text" n="eye" onClick={() => showPreview(true)}>
              Preview resume
            </Action>
          )}
          {error && error !== answerError && (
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
