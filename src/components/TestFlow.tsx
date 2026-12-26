'use client';

import { useRef, useState } from 'react';
import { resultPath, type PaidOption } from '@/lib/continuation';
import { useRouter } from 'next/navigation';
import { trackCareerEvent } from '@/lib/analytics';
import { api, ApiError, type AssessmentDraft } from '@/lib/api';
import { choices, questions } from '@/lib/question-bank';

function failureCopy(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Sign in with Google, then submit again.';
    if (error.code === 'rate_limited') return 'Too many attempts. Wait a moment, then try again.';
    if (error.code === 'timeout') return 'The secure service timed out. Your answers remain on this page; try again.';
    return error.message;
  }
  return error instanceof Error ? error.message : 'Your answers could not be submitted. Please try again.';
}

export function TestFlow({plan, offerSignIn}: {plan?: PaidOption; offerSignIn?: boolean} = {}) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [message, setMessage] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [busy, setBusy] = useState(false);
  const draftId = useRef<string | null>(null);
  const draftCreation = useRef<Promise<AssessmentDraft> | null>(null);
  const idempotencyKey = useRef('');
  const started = useRef(false);
  const question = questions[index];
  const hasAnswer = Boolean(answers[question.id]);

  async function persistDraft(next: Record<number, number>) {
    setSaveState('saving');
    try {
      if (draftId.current) {
        await api.updateAssessmentDraft(draftId.current, next);
      } else if (draftCreation.current) {
        const draft = await draftCreation.current;
        draftId.current = draft.id;
        await api.updateAssessmentDraft(draft.id, next);
      } else {
        draftCreation.current = api.createAssessmentDraft(next);
        const draft = await draftCreation.current;
        draftId.current = draft.id;
      }
      setSaveState('saved');
    } catch (error) {
      draftCreation.current = null;
      setSaveState('failed');
      setMessage(`Progress was not saved: ${failureCopy(error)}`);
    }
  }

  function choose(value: number) {
    const next = { ...answers, [question.id]: value };
    setAnswers(next);
    setMessage('');
    if (!started.current) {
      started.current = true;
      trackCareerEvent('test_start');
    }
    void persistDraft(next);
  }

  async function next() {
    if (!answers[question.id]) {
      setMessage('Choose the response that fits you best before continuing.');
      return;
    }
    if (index < questions.length - 1) {
      setIndex((current) => current + 1);
      setMessage('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (draftCreation.current) {
        const draft = await draftCreation.current;
        draftId.current = draft.id;
      }
      if (!idempotencyKey.current) idempotencyKey.current = window.crypto.randomUUID();
      const result = await api.submitAssessment(answers, {
        draftId: draftId.current || undefined,
        idempotencyKey: idempotencyKey.current,
      });
      trackCareerEvent('test_complete', { assessment_id: result.id });
      router.push(resultPath(result.id, plan));
    } catch (error) {
      setMessage(failureCopy(error));
      setBusy(false);
    }
  }

  return (
    <main id="main" className="test-main">
      <div className="assessment-layout">
      <div className="test-question-column">
      <div className="shell test-shell">
        {plan && offerSignIn && index === 0 && !hasAnswer && <p className="privacy-note">Already tested? <a className="text-link" href={'/v1/auth/google/start?return_to=' + encodeURIComponent('/test?plan=' + plan)}>Sign in to use a saved result</a></p>}
        <div className="progress-copy"><span>Question {index + 1} of {questions.length}</span><span>{Math.round(((index + 1) / questions.length) * 100)}%</span></div>
        <div className="progress" aria-label={`Test progress: question ${index + 1} of ${questions.length}`}><span style={{ width: `${((index + 1) / questions.length) * 100}%` }} /></div>
        <section className="panel question-panel" aria-labelledby="question">
          <p className="eyebrow">{question.dimension}</p>
          <h1 id="question">{question.text}</h1>
          <fieldset>
            <legend className="sr-only">Choose one response</legend>
            <div className="choice-list">
              {choices.map((choice) => (
                <label className={`choice ${answers[question.id] === choice.value ? 'selected' : ''}`} key={choice.value}>
                  <input type="radio" name={`q-${question.id}`} checked={answers[question.id] === choice.value} onChange={() => choose(choice.value)} />
                  <span>{choice.label}</span><small>{choice.value}</small>
                </label>
              ))}
            </div>
          </fieldset>
          {message && <p role="alert" className="error">{message}</p>}
          {!hasAnswer && !message && <p className="answer-required-hint">Choose one response to continue.</p>}
          <p className="privacy-note" aria-live="polite">
            {saveState === 'saving' ? 'Saving progress securely…' : saveState === 'saved' ? 'Progress saved to the secure service.' : saveState === 'failed' ? 'Progress is not saved. Retry by selecting your answer again.' : 'Progress is saved only through the secure service.'}
          </p>
          <div className="test-actions">
            <button className="btn btn-secondary" disabled={index === 0 || busy} onClick={() => setIndex((current) => current - 1)}>Back</button>
            <button className="btn btn-primary" data-consent-focus disabled={busy || !hasAnswer} onClick={next}>{busy ? 'Submitting securely…' : index === questions.length - 1 ? 'See my results' : 'Next question'}</button>
          </div>
        </section>
        <p className="privacy-note">Answers and results are not stored in browser storage. Final submission uses the secure API only.</p>
      </div>
      </div>
      <aside className="assessment-rail" aria-label="Assessment progress">
        <div><p className="eyebrow">Assessment progress</p><h2>{Math.round(((index + 1) / questions.length) * 100)}% complete</h2><p>Analyzing responses securely.</p></div>
        <ol>
          {['Interests & work style', 'Values & skills', 'Interests, style & skills', 'Interests & AI use'].map((label, sectionIndex) => {
            const start = sectionIndex * 10; const complete = index >= start + 10; const current = index >= start && index < start + 10;
            return <li className={current ? 'current' : complete ? 'complete' : ''} aria-current={current ? 'step' : undefined} key={label}><span>{complete ? '✓' : String(sectionIndex + 1).padStart(2, '0')}</span><div><strong>{label}</strong><small>{complete ? 'Complete' : current ? `Question ${index - start + 1} of 10` : 'Not started'}</small></div></li>;
          })}
        </ol>
        <p className="assessment-private">Your answers stay in the secure assessment service and are never stored in browser storage.</p>
      </aside>
      </div>
    </main>
  );
}
