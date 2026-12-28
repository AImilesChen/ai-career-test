import type { Level } from '@/lib/builder-path';
import {
  followUp,
  joinedNote,
  exampleLine,
  extraFields,
  note,
  themes,
  type Notes,
  type findings,
  type Supplement,
} from '@/lib/builder-coach';
import type { Signals } from '@/lib/builder-guide';

export function Strengths({
  entries,
  signals,
  notes,
  update,
  level,
}: {
  level: Level;
  entries: ReturnType<typeof findings>;
  signals: Signals;
  notes: Notes;
  update: (data: Notes) => void;
}) {
  const known = themes(entries)
    .filter((k) => k !== 'Work delivered')
    .slice(0, 3);
  // Ask for missing context before revisiting an already quantified outcome.
  const questions = [...entries].sort((a, b) => Number(a.measured) - Number(b.measured));
  const skills = signals.listed.filter(
    (s) =>
      !signals.criteria?.some((c) => c.kind === 'skill' && c.term.toLowerCase() === s.toLowerCase() && !c.supported),
  );
  function field(key: string, label: string, hint: string, rows = 2) {
    const props = {
      'aria-label': label,
      'data-note': key,
      placeholder: hint,
      value: notes[key] || '',
      maxLength: rows === 1 ? 130 : 1100,
      onChange: (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) =>
        update({ ...notes, [key]: e.target.value }),
    };
    return (
      <label className="field gfQuestion">
        {label}
        {rows === 1 ? <input {...props} /> : <textarea rows={rows} {...props} />}
      </label>
    );
  }
  return (
    <section className="gfCoach">
      {known.length > 0 && (
        <>
          <h3>What stands out</h3>
          <div className="gfThemes">
            {known.map((k) => (
              <span key={k}>{k}</span>
            ))}
          </div>
        </>
      )}
      {entries.length > 0 && (
        <>
          <p className="gfHint">Add context where it helps. All questions are optional.</p>
          {questions.map((f, i) => (
            <details key={f.id} className="gfFact" open={i === 0}>
              <summary>
                <span>
                  {f.label}
                  {joinedNote(f, notes) ? ' · Added' : ''}
                </span>
                {f.text}
              </summary>
              <small>{f.origin}</small>
              {field(f.id, f.question, f.hint)}
              <details className="gfMore">
                <summary>More context (optional)</summary>
                {field(f.id + '-outcome', followUp(f), 'Describe the outcome in your own words.')}
              </details>
              {joinedNote(f, notes) && (
                <p className="gfExample">
                  <b>Draft line</b>
                  {exampleLine(f, notes, level)}
                </p>
              )}
            </details>
          ))}
        </>
      )}
      <details className="gfFact">
        <summary>
          <span>Project{note(notes['example-task']) ? ' · Added' : ''}</span>
          {skills.length ? 'Show where you used ' + skills.slice(0, 3).join(', ') : 'Add a separate project'}
        </summary>
        {field('example-name', 'Project name', 'Include context, such as a course or personal project', 1)}
        {field('example-task', 'What did you work on?', 'Describe your role, task and tools.')}
        {field('example-method', 'What did you discover or change?', 'Explain the challenge and what you did.')}
        {field('example-result', 'What was the outcome?', 'Include how you checked the result, if known.')}
      </details>
      <details className="gfFact">
        <summary>Contact, education, skills & other details</summary>
        {(Object.keys(extraFields) as Supplement[]).map((key) => (
          <div key={key}>{field(key, extraFields[key], 'Add only missing information.')}</div>
        ))}
      </details>
    </section>
  );
}
