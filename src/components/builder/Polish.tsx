import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { answerRefs } from '@/lib/builder-material';
import type { Generated } from '@/lib/builder-studio';
import { declaredSkills } from '@/lib/builder-content';
import { organizeSections, writingEvidence } from '@/lib/builder-evidence';
import { WritingFeedback, cleanInput, outline, writingBlocks, type Writer, type Revision } from '@/lib/builder-generation';
import { noSignals } from '@/lib/builder-guide';
import { plain, readDraft, type Access, type Draft } from '@/lib/builder-model';
import { comparison } from '@/lib/builder-improvement';
import { relatedAnswers, detailPrompt, linkDetail, withDetails } from '@/lib/builder-versions';
import { fitResume } from '@/lib/builder-finish';
import type { Engine } from './local';
import type { Stage } from '@/lib/builder-strategy';
import { Action, Modal, StudioIcon, Field } from './StudioControls';

export type PolishTools = {
  access: (Access & { editPool: 'subscription' | 'report' }) | null;
  writer?: Writer;
  signedIn: boolean;
  loading: boolean;
  open: (e: MouseEvent<HTMLAnchorElement>, action: 'login' | 'plans' | 'membership') => void;
  refresh: () => Promise<boolean>;
  cancel: () => void;
};
export type Scope = 'all' | 'summary' | 'jobs' | 'projects';
type Props = {
  engine: Engine;
  d: Draft;
  material?: Draft;
  answers?: Generated['answers'];
  stage: Stage;
  posting?: string;
  focus: string[];
  scope: Scope;
  tools: PolishTools;
  apply: (d: Draft) => void;
  close: () => void;
};
export function Polish({
  engine,
  d,
  material,
  answers: originalAnswers,
  stage,
  posting = '',
  focus,
  scope,
  tools,
  apply,
  close,
}: Props) {
  const { access, writer, signedIn, loading } = tools;
  const whole = scope === 'all';
  const [original] = useState(d);
  const currentDraft = useRef<Draft | null>(d);
  useLayoutEffect(() => {
    currentDraft.current = d;
    return () => { currentDraft.current = null; };
  }, [d]);
  const [sourceDraft] = useState(whole && material ? material : d);
  const [sourceBlocks] = useState(() => writingBlocks(sourceDraft).blocks);
  const [initialPrompt] = useState(() => whole
    ? detailPrompt(sourceDraft, posting, answerRefs(sourceBlocks, originalAnswers))
    : undefined);
  const [feedback, setFeedback] = useState<WritingFeedback>();
  const [selectedRef, setSelectedRef] = useState('');
  const retryOptions = feedback && feedback.code !== 'WRITER_UNAVAILABLE'
    ? sourceBlocks.filter(b => b.id !== 'summary').flatMap(b => b.lines.map((line, i) => ({ line, ref:b.id + ':' + i })))
    : [];
  const ref = selectedRef || initialPrompt?.ref || retryOptions[0]?.ref;
  const prompt = ref && ref !== initialPrompt?.ref ? detailPrompt(sourceDraft, posting, [], ref) : initialPrompt;
  const [details, setDetails] = useState<Record<string,string>>({});
  const detail = ref ? details[ref] || '' : '';
  const setDetail = (value: string) => {
    if (ref) setDetails(previous => ({...previous, [ref]: value}));
  };
  const prepared = withDetails(sourceDraft, prompt, [detail]);
  const { blocks, projects } = writingBlocks(prepared);
  const listedSkills = whole ? declaredSkills(prepared.skills) : [];
  const names = new Map(
    blocks.map(({ id }) => {
      if (id.startsWith('job')) {
        const i = Number(id.slice(3)),
          j = d.jobs[i];
        return [id, [j.title || 'Role ' + (i + 1), j.company].filter(Boolean).join(' · ')] as const;
      }
      const i = Number(id.slice(7));
      return [id, 'Project ' + (i + 1) + (projects[i]?.header[0] ? ' · ' + projects[i].header[0] : '')] as const;
    }),
  );
  names.set('summary', d.summary.trim() ? 'Professional summary' : 'Write a summary from selected evidence');
  const [selected, setSelected] = useState(
    () =>
      new Set(
        [...names.keys()].filter(
          (id) =>
            scope === 'all' ||
            scope === id ||
            (scope === 'summary' && !d.summary.trim()) ||
            (scope === 'jobs' && id.startsWith('job')) ||
            (scope === 'projects' && id.startsWith('project')),
        ),
      ),
  );
  const mode = whole ? 'Advanced' : 'Balanced';
  const [target, setTarget] = useState(d.role.slice(0, 100));
  const [phase, setPhase] = useState<'' | 'prepare' | 'write' | 'layout'>(''),
    busy = !!phase,
    lock = useRef(false);
  const [error, setError] = useState('');
  const [changes, setChanges] = useState<Revision[]>([]);
  const [kept, keep] = useState<Set<string>>(new Set());
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [safeFocus] = useState(() => [...new Set(focus)].slice(0, 32));
  const [discard, confirmDiscard] = useState(false);
  const [checking, setChecking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const reviewing = !!changes.length;
  const title = reviewing ? 'Review AI suggestions' : whole ? 'Create your AI resume' : 'Polish with AI';
  const available = !!writer && access && access.edits > 0;
  const toggle = (source: Set<string>, id: string) => {
    const next = new Set(source);
    if (!next.delete(id)) next.add(id);
    return next;
  };

  const source = blocks.filter((b) => selected.has(b.id));
  const targetRoles = source
    .filter(
      (b) =>
        b.id.startsWith('job') &&
        target.trim() &&
        prepared.jobs[Number(b.id.slice(3))]?.title.trim().toLowerCase() === target.trim().toLowerCase(),
    )
    .map((b) => b.id);
  const label = (id: string) => names.get(id) || id;
  const plan = () =>
    outline(prepared, mode, target.trim(), { ...noSignals, priority: safeFocus }, stage, selected);
  const send = async () => {
    if (lock.current || !writer || !source.length) return;
    lock.current = true;
    setPhase('prepare');
    setError('');
    try {
      if (original !== d) throw Error('Your draft changed. Reopen this window to use the latest version.');
      readDraft(prepared);
      const task = plan();
      // Re-check the current draft, including manual edits and the last confirmed job.
      // The worker sees the job locally. Only validated priorities leave the browser.
      const analysis =
        whole && posting.trim()
          ? await engine.run({ type: 'guide', text: plain(prepared), job: posting })
          : undefined;
      const evidence = writingEvidence(
        task.input.blocks,
        posting,
        analysis && 'signals' in analysis ? analysis.signals : noSignals,
      );
      setPhase('write');
      const result = await writer.generate(
        whole
          ? cleanInput({
              ...task.input,
              whole: true,
              listedSkills,
              targetRoles,
              followUps: linkDetail(relatedAnswers(sourceDraft, answerRefs(sourceBlocks, originalAnswers)), prompt, sourceDraft, prepared),
              ...(evidence.anchors.length ? { anchors: evidence.anchors } : {}),
            })
          : task.input,
        whole ? comparison(writingBlocks(d).blocks) : undefined,
      );
      if (!result?.length) throw Error('No changes available.');
      if (whole) {
        setPhase('layout');
        try {
          const rewritten = readDraft(
            task.merge(
              prepared !== sourceDraft && prompt
                ? {
                    ...d,
                    ...(prompt.project
                      ? { projects: prepared.projects }
                      : { jobs: d.jobs.map((j, i) => (i === prompt.index ? prepared.jobs[i] : j)) }),
                  }
                : d,
              result,
            ).version,
          );
          const organized = organizeSections(rewritten, stage, evidence.anchors, task.input.blocks);
          const styled = plain(organized).length <= 24000 ? organized : rewritten;
          const ready = await fitResume(
            styled,
            stage,
            [...new Set([...evidence.skills, ...safeFocus])],
            !!access?.premium,
            async (draft) => {
              const output = await engine.run({ type: 'render', draft });
              if (!('pages' in output)) throw Error('render');
              return output.pages;
            },
          );
          if (currentDraft.current !== original) {
            setError('Your draft changed. Your latest edits were kept. Close this window to continue.');
            return;
          }
          apply(readDraft(ready));
          return;
        } catch {
          // Let the user shorten a large result locally without requesting a second edit.
          setError('The full version did not fit. Shorten the suggested text below without using another edit.');
        }
      }
      setChanges(result);
      keep(new Set(result.map((r) => r.id)));
      setTexts(Object.fromEntries(result.map((r) => [r.id, r.lines.join('\n')])));
    } catch (e) {
      if (whole && e instanceof WritingFeedback) {
        setFeedback(e);
        if (ref) setSelectedRef(ref);
      } else setError(e instanceof Error ? e.message : 'Check your balance before retrying.');
    } finally {
      lock.current = false;
      setPhase('');
    }
  };
  const done = () => {
    if (original !== d) {
      setError('This draft changed. Close the review and check your latest version.');
      return;
    }
    try {
      const picked = changes
        .filter((r) => kept.has(r.id))
        .map((r) => ({
          ...r,
          lines: texts[r.id]
            .split('\n')
            .map((l) => l.trim().replace(/^[•*-]\s+/, ''))
            .filter(Boolean),
        }));
      if (!picked.length || picked.some((r) => !r.lines.length))
        return setError('Enter text or deselect the empty suggestion.');
      const next = plan().merge(d, picked).version;
      readDraft(next);
      apply(next);
    } catch {
      setError('Shorten the selected suggestions to fit the resume.');
    }
  };
  const leave = () => {
    if (lock.current) return;
    if (reviewing && !discard) {
      confirmDiscard(true);
      return;
    }
    close();
  };
  const link = (action: 'login' | 'plans' | 'membership') => (e: MouseEvent<HTMLAnchorElement>) => {
    setError('');
    setWaiting(true);
    tools.open(e, action);
  };
  return (
    <Modal
      key={discard ? 'discard' : reviewing ? 'review' : busy ? 'busy' : 'setup'}
      title={whole && busy ? 'Creating your resume' : title}
      close={leave}
      locked={busy}
      big={reviewing}
    >
      <div className="polish" aria-busy={busy}>
        {reviewing ? (
          discard ? (
            <>
              <h3>Discard these suggestions?</h3>
              <p>Your resume will stay unchanged. The edit has already been used.</p>
              <Action c="primary wide" onClick={() => confirmDiscard(false)}>
                Continue reviewing
              </Action>
              <Action c="text" onClick={close}>
                Discard suggestions
              </Action>
            </>
          ) : (
            <>
              <p>1 edit used. Check the facts, edit the wording and uncheck anything you don’t want.</p>
              {changes.map((r) => {
                const before = blocks.find((b) => b.id === r.id)?.lines.join('\n');
                return (
                  <section className="polishChange" key={r.id}>
                    <label className="selectLine">
                      <input type="checkbox" checked={kept.has(r.id)} onChange={() => keep(toggle(kept, r.id))} />
                      {label(r.id)}
                    </label>
                    <p>{r.reason}</p>
                    <div className="polishCompare">
                      <div>
                        <b>Current</b>
                        <p>{before || 'No summary yet'}</p>
                      </div>
                      <Field
                        title="Suggested wording"
                        rows={Math.max(4, Math.min(12, Math.ceil(texts[r.id].length / 42) + r.lines.length))}
                        v={texts[r.id]}
                        put={(v) => setTexts({ ...texts, [r.id]: v })}
                      />
                    </div>
                    {r.id === 'summary' && r.refs?.length ? (
                      <details>
                        <summary>Supporting lines</summary>
                        {r.refs.map((ref) => {
                          const [id, i] = ref.split(':');
                          return <p key={ref}>{source.find((b) => b.id === id)?.lines[Number(i)]}</p>;
                        })}
                      </details>
                    ) : null}
                  </section>
                );
              })}
              <Action c="primary wide" disabled={!kept.size} onClick={done}>
                Apply selected ({kept.size})
              </Action>
              <Action c="text" onClick={leave}>
                Keep current draft
              </Action>
            </>
          )
        ) : busy ? (
          <div className="generationProgress" role="status" aria-live="polite" aria-atomic="true">
            <div aria-hidden="true">
              <span />
            </div>
            <b>
              {!whole
                ? 'Preparing suggestions…'
                : phase === 'prepare'
                  ? 'Reviewing your experience…'
                  : phase === 'write'
                    ? target.trim()
                      ? 'Writing for ' + target.trim() + '…'
                      : 'Rewriting your resume…'
                    : 'Fitting your resume to the page…'}
            </b>
            <p>Keep this window open. Your current draft is safe.</p>
          </div>
        ) : loading ? (
          <p role="status">Checking access…</p>
        ) : !blocks.length ? (
          <p>Add a summary, work experience or a project first.</p>
        ) : !available ? (
          <>
            {signedIn && !access ? (
              <p>We couldn’t verify your plan. Refresh access before making a purchase.</p>
            ) : access?.pro ? (
              <>
                <p>
                  All shared AI edits have been used this period. You can still edit, compare jobs and download
                  your resume.
                </p>
                <a
                  className="primary wide"
                  target="_blank"
                  rel="noopener noreferrer"
                  href="/workspace?tab=membership"
                  onClick={link('membership')}
                >
                  View membership
                </a>
              </>
            ) : (
              <>
                <p>
                  {access?.reports
                    ? 'Your report edits are used. Keep your templates and Word downloads.'
                    : whole
                      ? 'Get a second version with a tailored summary, stronger bullets and automatic formatting. Your free PDF stays available.'
                      : 'Improve your wording and review the changes before applying them.'}
                </p>
                {!access?.reports && (
                  <div className="offer">
                    <b>Full Career Report · $9.99 once</b>
                    <p>3 AI edits, premium templates and Word export. Requires a completed career test.</p>
                  </div>
                )}
                <div className="offer">
                  <b>Career Pro · $19.99/month</b>
                  <p>20 shared AI edits per month, Word export and cover letters. Renews until canceled.</p>
                </div>
                {access?.legacy && <p>Your existing pack access stays separate.</p>}
                <a
                  className="primary wide"
                  target="_blank"
                  rel="noopener noreferrer"
                  href="/pricing?from=resume"
                  onClick={link('plans')}
                >
                  {access?.reports ? 'View Career Pro' : 'Compare plans'} <StudioIcon n="up" />
                </a>
                {!signedIn && (
                  <a
                    className="text"
                    target="_blank"
                    rel="noopener noreferrer"
                    href="/workspace"
                    onClick={link('login')}
                  >
                    Already paid? Sign in
                  </a>
                )}
              </>
            )}
            {(waiting || signedIn) && (
              <Action
                c="text"
                disabled={checking}
                onClick={async () => {
                  setChecking(true);
                  setError('');
                  if (!(await tools.refresh()))
                    setError('Access not confirmed. Check the signed-in account before paying again.');
                  setChecking(false);
                }}
              >
                {checking ? 'Checking…' : 'Refresh access'}
              </Action>
            )}
            <Action c="text" onClick={close}>
              Keep editing for free
            </Action>
          </>
        ) : (
          <>
            <div className="balance">
              <StudioIcon n="spark" />
              {access.editPool === 'subscription'
                ? 'Career Pro · ' + access.edits + ' shared edits left this period'
                : 'Full Career Report · ' + access.edits + ' one-time edits left'}
            </div>
            {whole ? (
              <>
                {feedback && <div className="writingFeedback" role="status">
                  <strong>{feedback.message}</strong>
                  {feedback.preview.length > 0 && <details>
                    <summary>Preview suggested edits</summary>
                    {feedback.preview.map(item => <section key={item.id}>
                      <b>{label(item.id)}</b>
                      <ul>{item.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
                    </section>)}
                  </details>}
                </div>}
                {prompt ? (
                  <div className="extraFacts">
                    {retryOptions.length > 1 ? <label>{prompt.context}
                      <select aria-label="Choose an example" value={ref} onChange={e => setSelectedRef(e.target.value)}>
                        {retryOptions.map(option => <option key={option.ref} value={option.ref}>
                          {option.line.slice(0, 72)}
                        </option>)}
                      </select>
                    </label> : <div className="factSource">
                      <span>{prompt.context}</span>
                      <strong>{prompt.line}</strong>
                    </div>}
                    <Field
                      title={prompt.question + ' (optional)'}
                      placeholder={prompt.hint || undefined}
                      rows={3}
                      maxLength={600}
                      v={detail}
                      put={(value) => {
                        setDetail(value);
                        setError('');
                      }}
                    />
                    {prompt.choices.length > 0 && (
                      <div className="taskPicks">
                        {prompt.choices.map((choice) => (
                          <Action
                            key={choice}
                            disabled={
                              detail.toLowerCase().includes(choice.toLowerCase()) ||
                              detail.length + choice.length + 2 > 600
                            }
                            onClick={() => {
                              setDetail(
                                [detail.trim().replace(/[.]$/, ''), choice].filter(Boolean).join('. ') + '.',
                              );
                              setError('');
                            }}
                          >
                            {choice}
                          </Action>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="rewriteGoal">
                    {target.trim() ? (
                      <>
                        Tailor your summary, experience and layout for <strong>{target.trim()}</strong>.
                      </>
                    ) : (
                      'Refine your summary, experience and layout.'
                    )}
                  </p>
                )}
              </>
            ) : (
              <>
                <h3>Choose sections</h3>
                {['summary', ...blocks.map((b) => b.id).filter((id) => id !== 'summary')].map((id) => (
                  <label key={id} className="selectLine">
                    <input
                      type="checkbox"
                      checked={selected.has(id)}
                      onChange={() => {
                        setSelected(toggle(selected, id));
                        setError('');
                      }}
                    />
                    {label(id)}
                  </label>
                ))}
                <Field title="Target role (optional)" v={target} maxLength={100} put={setTarget} />
              </>
            )}
            {source.length ? (
              <details>
                <summary>Preview what goes to DeepSeek</summary>
                {whole && posting.trim() && <p>The full job posting stays on this device.</p>}
                <p>{[target.trim(), stage, mode, ...safeFocus].filter(Boolean).join(' · ')}</p>
                {whole && targetRoles.length > 0 && (
                  <p>Matching job titles are confirmed for the selected roles.</p>
                )}
                {listedSkills.length > 0 && <p>Listed skills · {listedSkills.join(', ')}</p>}
                {source.map((b) => (
                  <p key={b.id}>{b.lines.join('\n')}</p>
                ))}
              </details>
            ) : (
              <p>Select at least one section with text.</p>
            )}
            {(!whole || (!error && !feedback)) && (
              <p>
                {whole
                  ? 'Similar drafts use no edit. Undoing a rewrite won’t refund the edit.'
                  : 'Check for private details before sending to DeepSeek. Suggestions cost 1 edit, even if you decline them.'}
              </p>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <Action n="spark" c="primary wide" onClick={send} disabled={!source.length || original !== d}>
              {whole ? feedback ? 'Try again · 1 edit' : 'Generate resume · 1 edit' : 'Generate suggestions · 1 edit'}
            </Action>
            {whole && (
              <Action c="text" onClick={close}>
                Keep my current resume
              </Action>
            )}
          </>
        )}
        {error && (!available || reviewing || !blocks.length) && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
