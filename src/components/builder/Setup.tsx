import { useState, useMemo, useEffect } from 'react';
import { type Draft, plain, position, readDraft, parseResume } from '@/lib/builder-model';
import { strategy, stages, stageAdvice, type Stage } from '@/lib/builder-strategy';
import { findings, followUp, type Notes } from '@/lib/builder-coach';
import type { Level } from '@/lib/builder-path';
import { noSignals } from '@/lib/builder-guide';
import { generate, type Generated } from '@/lib/builder-studio';
import catalog from '@/lib/occupation-index.json';
import { type Engine } from './local';
import { Action, Setting, Field, Preview, usePaper, Modal } from './StudioControls';
import { StartPanel } from './StartPanel';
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
  const [notes, answer] = useState<Notes>({});
  const [sig, signals] = useState(noSignals);
  const [index, setIndex] = useState(0),
    [mode, setMode] = useState('work'),
    [search, find] = useState('');
  const [style, setLevel] = useState<Level>('Balanced'),
    [pending, setPending] = useState(false),
    [error, setError] = useState('');
  const origin = usePaper(base, engine);
  const plan = useMemo(
    () => strategy(base, role, jd, sig, catalog, stage, override),
    [base, role, jd, sig, stage, override],
  );
  const qs = useMemo(
    () =>
      findings(base, { ...sig, priority: plan.priorities }, plan).sort(
        (a, b) => Number(a.measured) - Number(b.measured),
      ),
    [base, sig, plan],
  );
  const q = qs[index] || qs[0];
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  function move(s: string) {
    setError('');
    go(s);
    setIndex(0);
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
      if (plain(parsed) !== plain(base)) answer({});
      setBase(parsed);
      setRole(target || role || parsed.role);
      setStage(
        mode === 'project' ? 'student' : strategy(parsed, target || role || parsed.role, jd, noSignals, catalog).stage,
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
    if (!role.trim()) return setError('Enter a target role to continue.');
    if (step === 'goal') {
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
      const input = created
        ? { ...base, role: role.trim(), title: (base.name.trim() + ' · ' + role.trim()).slice(0, 100) }
        : base;
      finish(generate(input, role.trim(), jd, stage, notes, sig, override, style), jd, raw);
    } catch {
      setError('Check your text length and the details you added.');
    }
  }
  const bf = (
    k: 'name' | 'contact' | 'projects' | 'skills' | 'education',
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
          <Field title="Resume text" rows={12} v={raw} put={setText} placeholder="Paste your resume here…" />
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
        <p>Start with a role or a project. You can add more later.</p>
        <div className="pair">
          {bf('name', 'Full name')}
          {bf('contact', 'Email or phone')}
        </div>
        <div className="switch">
          {['work', 'project'].map((k) => (
            <Action key={k} c={k === mode ? 'selected' : ''} onClick={() => setMode(k)}>
              {k === 'work' ? 'Work experience' : 'Project or coursework'}
            </Action>
          ))}
        </div>
        {mode === 'work' ? (
          <>
            {base.jobs.map((j, i) => (
              <Work key={i} j={j} i={i} initial jobs={base.jobs} change={(jobs) => setBase({ ...base, jobs })} />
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
        {bf('skills', 'Skills', 2, 'Separate with commas')}
        {bf('education', 'Education', 2, 'Degree, school and year')}
      </>
    ) : step === 'goal' ? (
      <>
        <h1>
          What role are you <em>targeting?</em>
        </h1>
        <p>We’ll use this to choose which experience to highlight.</p>
        <Field
          title="Target role"
          maxLength={100}
          v={role}
          put={(v) => {
            setRole(v);
            setOccupation(undefined);
          }}
          placeholder="e.g. Product Designer"
          list="occupations"
        />
        <datalist id="occupations">
          {catalog.map((o) => (
            <option key={o.code}>{o.title}</option>
          ))}
        </datalist>
        <Setting title="Career stage" opts={stages} v={stage} put={(v) => setStage(v as Stage)} />
        <details>
          <summary>Related occupation · {plan.occupation?.title || 'Use my text only'}</summary>
          <Field title="Find a different occupation" v={search} put={find} placeholder="Search by job title" />
          <div className="picks">
            {catalog
              .filter((o) => o.title.toLowerCase().includes(search.toLowerCase()))
              .slice(0, 8)
              .map((o) => (
                <Action c="text" key={o.code} onClick={() => setOccupation(o.code)}>
                  {o.title}
                </Action>
              ))}
            <Action c="text" onClick={() => setOccupation('')}>
              Use my text only
            </Action>
          </div>
        </details>
        {jdField}
      </>
    ) : (
      <>
        <h1>
          Bring out your <em>strengths</em>
        </h1>
        <p>{stageAdvice[stage]}</p>
        <div className="chips">
          {[...new Set(qs.map((f) => f.label))].slice(0, 3).map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
        {q ? (
          <>
            <div className="row between">
              <b>Optional details</b>
              <div className="row controls">
                <Action
                  label="Previous question"
                  n="left2"
                  disabled={index === 0}
                  onClick={() => setIndex(index - 1)}
                />
                {index + 1} / {qs.length}
                <Action
                  label="Next question"
                  n="right2"
                  disabled={index >= qs.length - 1}
                  onClick={() => setIndex(index + 1)}
                />
              </div>
            </div>
            <div className="quote">
              <small>{q.origin}</small>
              {q.text}
            </div>
            <Field
              title={q.question}
              rows={4}
              maxLength={500}
              v={notes[q.id]}
              put={(v) => answer({ ...notes, [q.id]: v })}
              placeholder={q.hint}
            />
            <details key={q.id}>
              <summary>Add more context</summary>
              <Field
                title={followUp(q)}
                rows={3}
                maxLength={500}
                v={notes[q.id + '-outcome']}
                put={(v) => answer({ ...notes, [q.id + '-outcome']: v })}
              />
            </details>
          </>
        ) : (
          <p>No work examples were found. You can add them in the editor.</p>
        )}
        <Setting
          title="Editing style"
          v={style}
          put={(v) => setLevel(v as Level)}
          opts={{ Conservative: 'Light edits', Balanced: 'Balanced', Advanced: 'Prioritize the strongest evidence' }}
        />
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
        <div className="form box">
          {intro}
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
              {pending ? 'Checking…' : step === 'focus' ? 'Generate resume' : 'Continue'}
            </Action>
          </div>
        </div>
        <aside>
          {step === 'new' && !base.name ? (
            <div className="blank">
              <div className="study" />
              <h2>Your resume starts here</h2>
              <p>Add a few details to see your first draft.</p>
            </div>
          ) : (
            <>
              <div className="row between">
                <b>{base.name || 'Your resume'}</b>
                <small>Original</small>
              </div>
              <Preview mini doc={origin} />
            </>
          )}
        </aside>
      </section>
    </>
  );
}
