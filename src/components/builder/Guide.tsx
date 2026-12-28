import { useEffect, useRef, useState } from 'react';
import { strategy, stages, stageAdvice, type Stage, type Occupation } from '@/lib/builder-strategy';
import { plain, parseResume, readDraft, type Draft } from '@/lib/builder-model';
import { newProfile, noSignals, type Profile, type Signals } from '@/lib/builder-guide';
import {
  assemble,
  initialSelection,
  choose,
  evidenceDraft,
  versionEdits,
  chosenVersion,
  type Proof,
  type Level,
} from '@/lib/builder-path';
import { outline, type Writer } from '@/lib/builder-generation';
import { findings, addNotes, localReview, type LocalReview } from '@/lib/builder-coach';
import { Strengths } from './Strengths';
import { Review } from './Review';
import { Pick, Criteria } from './Selection';
import type { Engine } from './local';
import { Icon } from './Shared';
import './guide.css';

type PickReview = { choices: LocalReview['choices']; summaries: string[] };
type Props = {
  origin?: React.ReactNode;
  writer?: Writer;
  engine: Engine;
  theme: Draft['theme'];
  layout: Draft['layout'];
  role?: string;
  current?: Draft;
  raw?: string;
  postingText?: string;
  columns: boolean;
  finish: (base: Draft, final: Draft, job: string) => void;
  manual: () => void;
};
type Result = Partial<PickReview> & {
  sources?: Record<string, string[]>;
  version: Draft;
  reasons: Record<string, string>;
  ai: boolean;
};
export function Guide({
  origin,
  writer,
  engine,
  theme,
  role,
  raw,
  columns,
  finish,
  manual,
  layout,
  current,
  postingText = '',
}: Props) {
  const create = raw === undefined;
  const [profile, setProfile] = useState(() => newProfile(role));
  const titles = useRef(['', '']);
  const [extras, setExtras] = useState<Profile[]>([]);
  const [source, setSource] = useState(raw || '');
  const [posting, setPosting] = useState(postingText);
  const [target, setTarget] = useState(role || '');
  const [level, setLevel] = useState<Level>('Balanced');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [proofs, setProofs] = useState<Record<string, Proof>>({});
  const [choice, setChoice] = useState(initialSelection);
  const [base, setBase] = useState<Draft>();
  const [review, setReview] = useState<Result>();
  const [analysis, setAnalysis] = useState<{ key: string; s: Signals; failed?: boolean }>();
  const [status, setStatus] = useState('');
  const [running, setRunning] = useState(false);
  const [consent, setConsent] = useState(false);
  const guard = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const active = useRef(true);
  const imported = current || { ...parseResume(source), theme, layout };
  const selected = choose(base || imported, choice);
  const text = base ? plain(selected) : '';
  const key = JSON.stringify([text, posting]);
  const live = analysis?.key === key ? analysis.s : noSignals;
  const roleName = (create ? profile.role : target).trim();
  const [stage, setStage] = useState<Stage>();
  const [occupation, setOccupation] = useState<string>();
  const [catalog, setCatalog] = useState<Occupation[]>();
  useEffect(() => {
    if (base && !catalog)
      void import('@/lib/occupation-index.json')
        .then((m) =>
          setCatalog(
            m.default
              .map(({ code, title, summary }) => ({ code, title, summary }))
              .sort((a, b) => a.title.localeCompare(b.title)),
          ),
        )
        .catch(() => setCatalog([]));
  }, [base, catalog]);
  const plan = strategy(selected, roleName, posting, live, catalog || [], stage, occupation);
  const entries = findings(selected, { ...live, priority: plan.priorities }, plan);
  const changed =
    !!base ||
    source !== (raw || '') ||
    posting !== postingText ||
    !!extras.length ||
    target !== (role || '') ||
    JSON.stringify(profile) !== JSON.stringify(newProfile(role));
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);
  useEffect(() => {
    if (!text) return;
    let alive = true;
    const timer = setTimeout(() => {
      engine
        .run({ type: 'guide', text, job: posting })
        .then((r) => {
          if (alive && 'signals' in r) setAnalysis({ key, s: r.signals });
        })
        .catch(() => {
          if (alive) setAnalysis({ key, s: noSignals, failed: true });
        });
    }, 120);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key, text, posting, engine]);
  function top() {
    requestAnimationFrame(() => {
      root.current?.closest('dialog')?.scrollTo(0, 0);
      root.current?.querySelector<HTMLElement>('[data-step]')?.focus({ preventScroll: true });
    });
  }
  function fail(e: unknown) {
    setStatus(
      e instanceof Error && e.message !== 'length' ? e.message : 'Shorten the text to fit a 24,000 character resume.',
    );
    top();
  }
  const prior = useRef('');
  function clearInputs() {
    if (
      (Object.values(answers).some(Boolean) || Object.values(proofs).some((p) => p.text)) &&
      !window.confirm('Changing your selection resets the optional answers tied to it. Continue?')
    )
      return false;
    setAnswers({});
    setProofs({});
    return true;
  }
  function prepare() {
    try {
      const d = create ? assemble([profile, ...extras], theme, layout) : readDraft(imported);
      if (!plain(d).trim()) throw Error('Add your resume first.');
      const signature = JSON.stringify([plain(d), posting, target]);
      if (signature !== prior.current) {
        if (!clearInputs()) return;
        setChoice(initialSelection());
        setOccupation(undefined);
      }
      prior.current = signature;
      setBase(d);
      setStatus('');
      top();
    } catch (e) {
      fail(e);
    }
  }
  async function generate(ai = false) {
    if (!base || running || guard.current) return;
    guard.current = true;
    setRunning(true);
    setStatus('');
    try {
      const filled = evidenceDraft(addNotes(selected, entries, answers, level), {}, proofs, live);
      let signals = live;
      if (plain(filled) !== text) {
        const reply = await engine.run({ type: 'guide', text: plain(filled), job: posting }).catch(() => null);
        if (reply && 'signals' in reply) signals = reply.signals;
      }
      if (!active.current) return;
      const activePlan = strategy(filled, roleName, posting, signals, catalog || [], plan.stage, occupation);
      signals = { ...signals, priority: activePlan.priorities };
      const edits = versionEdits(base, selected, filled, signals, create, !!Object.keys(choice.order).length, level);
      const label = posting.trim() ? roleName || posting.trim().split('\n')[0].slice(0, 46) : roleName;
      const title =
        posting.trim() || roleName
          ? [base.name, label || 'Job version'].filter(Boolean).join(' – ').slice(0, 100)
          : base.title;
      const local = localReview(
        selected,
        filled,
        chosenVersion(base, edits, [], title),
        signals,
        entries,
        answers,
        level,
        !!Object.keys(choice.order).length,
        roleName,
        activePlan,
      );
      const { version, reasons } = local;
      if (ai) {
        if (!writer || !consent) throw Error('Check AI access and confirm the selected text.');
        const scope = outline(
          filled,
          level,
          roleName || (!posting.trim() ? filled.role : ''),
          signals,
          activePlan.stage,
        );
        const result = await writer.generate(scope.input);
        if (!active.current) return;
        const generated = scope.merge(version, result);
        setReview({
          sources: generated.sources,
          version: readDraft(generated.version),
          reasons: { ...reasons, ...generated.reasons },
          ai: true,
        });
      } else setReview({ ...local, ai: false });
      setConsent(false);
      top();
    } catch (e) {
      fail(e);
    } finally {
      if (ai) setConsent(false);
      guard.current = false;
      setRunning(false);
    }
  }
  const field = (
    k: Exclude<keyof Profile, 'project'>,
    title: string,
    hint: string,
    multi = false,
    required = false,
    item = profile,
    change = setProfile,
  ) => {
    const props = {
      value: item[k],
      placeholder: hint,
      required,
      maxLength: multi ? 3000 : 150,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        change({ ...item, [k]: e.target.value }),
    };
    return (
      <label className={'field ' + (multi ? 'span' : '')}>
        {title}
        {required ? ' *' : ''}
        {multi ? <textarea rows={2} {...props} /> : <input {...props} />}
      </label>
    );
  };
  const step = review ? 2 : base ? 1 : 0;
  return (
    <div ref={root} className="guideflow" data-changed={changed} aria-busy={running}>
      <div className="gfSteps">
        {['Your details', 'Focus', 'Review'].map((name, i) => (
          <span key={name} aria-current={step === i ? 'step' : undefined} className={i <= step ? 'done' : ''}>
            {i + 1} · {name}
          </span>
        ))}
      </div>
      {status && (
        <p className="error" role="alert">
          {status}
        </p>
      )}
      {base && review ? (
        <Review
          {...review}
          omit={choice.omit}
          base={base}
          posting={posting}
          signals={live}
          engine={engine}
          back={() => {
            setReview(undefined);
            top();
          }}
          finish={(d) => finish(base, d, posting)}
        />
      ) : base ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
        >
          <div className="gfIntro" tabIndex={-1} data-step>
            <b>
              {!text
                ? 'Keep some content'
                : analysis?.key !== key
                  ? 'Checking your experience…'
                  : analysis.failed
                    ? 'Check unavailable · editing still works'
                    : posting.trim()
                      ? live.required
                        ? live.supported + ' of ' + live.required + ' required skills supported'
                        : 'No required skills identified'
                      : 'Review your strengths'}
            </b>
            <p>{posting.trim() ? 'Review the evidence or skip to your draft.' : 'Your original stays unchanged.'}</p>
          </div>
          <fieldset
            disabled={running}
            onChangeCapture={(e) => {
              if ((e.target as HTMLElement).getAttribute('type') !== 'checkbox') setConsent(false);
            }}
          >
            <div className="gfPlan">
              <div className="gfGrid">
                <label className="field">
                  Career stage
                  <select value={plan.stage} onChange={(e) => setStage(e.target.value as Stage)}>
                    {Object.entries(stages).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Related occupation
                  <select
                    disabled={!catalog?.length}
                    value={plan.occupation?.code || ''}
                    onChange={(e) => setOccupation(e.target.value)}
                  >
                    <option value="">{catalog ? 'Use my text only' : 'Finding a match…'}</option>
                    {catalog?.map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="gfHint">{stageAdvice[plan.stage]}</p>
              {plan.evidence.length > 0 && (
                <p className="gfHint">Used in your work · {plan.evidence.slice(0, 6).join(', ')}</p>
              )}
            </div>
            <Pick
              base={base}
              choice={choice}
              update={(next) => {
                if (clearInputs()) {
                  setChoice(next);
                  setConsent(false);
                }
              }}
            />
            {analysis?.key === key && (
              <>
                <Criteria d={selected} s={live} proofs={proofs} change={setProofs} />
                <Strengths level={level} entries={entries} signals={live} notes={answers} update={setAnswers} />
              </>
            )}
            <h3>Editing style</h3>
            <div className="gfType">
              {(['Conservative', 'Balanced', 'Advanced'] as const).map((v) => (
                <button
                  type="button"
                  key={v}
                  aria-pressed={level === v}
                  onClick={() => {
                    setLevel(v);
                    setConsent(false);
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
            <p className="gfHint">
              {level === 'Conservative'
                ? 'Keep your order and make light wording edits.'
                : level === 'Balanced'
                  ? 'Highlight strengths, refine wording and group your skills.'
                  : 'Prioritize relevant work and remove duplicate bullets.'}
            </p>
            {writer && (
              <div className="gfIntro">
                <b>AI rewrite · optional</b>
                <p>
                  Send selected experience, projects, summary, target role and skill priorities to DeepSeek. Remove
                  private details first. A successful rewrite uses one of your {writer.remaining} edits, even if you
                  decline the wording.
                </p>
                <label className="gfSelect">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                  Allow this rewrite
                </label>
                <button
                  type="button"
                  className="btn"
                  disabled={!catalog || !consent || running || !text || analysis?.key !== key}
                  onClick={() => void generate(true)}
                >
                  Generate with AI · 1 edit
                </button>
              </div>
            )}
          </fieldset>
          <div className="gfFoot">
            <button
              type="button"
              className="link"
              disabled={running}
              onClick={() => {
                setConsent(false);
                setBase(undefined);
                setStatus('');
                top();
              }}
            >
              Back
            </button>
            <button className="btn" type="submit" disabled={!catalog || running || !text || analysis?.key !== key}>
              {running
                ? 'Preparing…'
                : create
                  ? 'Generate my resume'
                  : current
                    ? 'Review changes'
                    : 'Generate improved resume'}
              <Icon name="right" />
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            prepare();
          }}
        >
          <div className="gfIntro" data-step tabIndex={-1}>
            <b>
              {create
                ? 'Start with your experience'
                : [imported.name, imported.role].filter(Boolean).join(' · ') || 'Check your details'}
            </b>
            <p>
              {create
                ? 'Include jobs, internships or projects.'
                : current
                  ? 'Tailoring creates a separate copy.'
                  : 'Check the imported details. Your original stays available.'}
            </p>
          </div>
          {origin}
          {!create && (
            <label className="field">
              Target role (optional)
              <input
                value={target}
                maxLength={100}
                placeholder={imported.role || 'Job title'}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
          )}
          <details className="gfDetails" open={!!current || !!postingText}>
            <summary>
              Job description <span>(optional)</span>
            </summary>
            <textarea
              aria-label="Target job description"
              value={posting}
              maxLength={12000}
              placeholder="Paste a posting to compare your skills and choose relevant experience."
              onChange={(e) => setPosting(e.target.value)}
            />
          </details>
          {create ? (
            <div className="gfGrid">
              {field('name', 'Full name', 'Your name', false, true)}
              {field('role', 'Target role', 'Job you want', false, true)}
              {field('contact', 'Contact details', 'Email, phone or location')}
              {field('skills', 'Skills', 'Separate with commas')}
              <div className="gfType span">
                {[false, true].map((v) => (
                  <button
                    type="button"
                    key={String(v)}
                    aria-pressed={profile.project === v}
                    onClick={() => {
                      titles.current[Number(profile.project)] = profile.title;
                      setProfile({ ...profile, project: v, title: titles.current[Number(v)] });
                    }}
                  >
                    {v ? 'Project or coursework' : 'Work experience'}
                  </button>
                ))}
              </div>
              {field(
                'title',
                profile.project ? 'Project name' : 'Job title',
                profile.project ? 'Course or personal project' : 'Role you held',
                false,
                !profile.project,
              )}
              {!profile.project && field('company', 'Company', 'Organization')}
              {field('dates', 'Dates', 'e.g. 2023 – Present')}
              {field('tool', 'Tool used for the first task', 'Optional, e.g. Excel')}
              {field('task', 'What did you do?', 'One action per line, e.g. Built a weekly sales report', true, true)}
              {field(
                'result',
                'What changed as a result?',
                profile.project
                  ? 'Project outcome, if known.'
                  : 'One sentence about your first task. Leave blank if unknown.',
                true,
              )}

              {extras.map((v, i) => {
                const set = (value: React.SetStateAction<Profile>) =>
                  setExtras(extras.map((r, n) => (i === n ? (typeof value === 'function' ? value(r) : value) : r)));
                return (
                  <div className="span gfGrid gfExtra" key={i}>
                    <div className="span row split">
                      <b>{v.project ? 'Project' : 'Work experience'}</b>
                      <button
                        type="button"
                        className="link"
                        onClick={() => setExtras(extras.filter((_, n) => n !== i))}
                      >
                        Remove
                      </button>
                    </div>
                    {field('title', v.project ? 'Project name' : 'Job title', 'Title', false, true, v, set)}
                    {!v.project && field('company', 'Company', 'Organization', false, false, v, set)}
                    {field('dates', 'Dates', 'Dates', false, false, v, set)}
                    {field('tool', 'Tool used', 'Optional', false, false, v, set)}
                    {field('task', 'What did you do?', 'One action per line', true, true, v, set)}
                    {field(
                      'result',
                      'What changed as a result?',
                      v.project ? 'Project outcome' : 'Result of the first task',
                      true,
                      false,
                      v,
                      set,
                    )}
                  </div>
                );
              })}
              <div className="span row split">
                {[false, true].map((project) => (
                  <button
                    key={String(project)}
                    className="link"
                    type="button"
                    onClick={() => setExtras([...extras, { ...newProfile(), project }])}
                  >
                    {project ? '+ Add project' : '+ Add role'}
                  </button>
                ))}
              </div>
              {field('education', 'Education', 'Degree, school and dates', true)}
            </div>
          ) : (
            !current && (
              <details
                className="gfDetails"
                open={
                  columns || !imported.name || (!imported.jobs.some((j) => j.lines || j.title) && !imported.projects)
                }
              >
                <summary>{columns ? 'Check the reading order of both columns' : 'Check imported text'}</summary>
                <textarea
                  aria-label="Resume text"
                  value={source}
                  maxLength={24000}
                  onChange={(e) => setSource(e.target.value)}
                />
              </details>
            )
          )}
          <div className="gfFoot">
            <button
              type="button"
              className="link"
              onClick={() => {
                if (create) {
                  if (!changed || window.confirm('Discard these details?')) manual();
                } else if (current) manual();
                else if (source.trim()) finish(imported, imported, posting);
              }}
            >
              {create ? 'Open blank editor' : current ? 'Cancel' : 'Keep original'}
            </button>
            <button className="btn" type="submit" disabled={!create && !source.trim()}>
              {posting.trim() ? 'Check job fit' : 'Continue'}
              <Icon name="right" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
