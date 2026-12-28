import { useId, useState } from 'react';
import { WorkDates } from './WorkDates';
import { RoleSearch } from './RoleSearch';
import { taskCue, taskOptions } from '@/lib/builder-interview';
import { type Position } from '@/lib/builder-model';
import { Field, Action } from './StudioControls';
export function Work({
  j,
  i,
  initial = false,
  problem,
  fieldError,
  jobs,
  change,
}: {
  j: Position;
  i: number;
  initial?: boolean;
  fieldError?: { field: string; message: string };
  problem?: { row: number; message: string };
  jobs: Position[];
  change: (items: Position[]) => void;
}) {
  const id = useId();
  const cue = taskCue(j.lines);
  const { choices, matched } = taskOptions(j.title, cue);
  const [undo, remember] = useState<{ before: string; after: string }>();
  const put = (key: keyof Position, value: string) =>
    change(jobs.map((item, n) => (i === n ? { ...item, [key]: value } : item)));
  const inp = (key: keyof Position, title: string, rows?: number, placeholder?: string) => (
    <Field
      data-key={key === 'lines' ? 'position-' + i : undefined}
      error={fieldError?.field === key ? fieldError.message : undefined}
      title={title}
      rows={rows}
      placeholder={placeholder}
      v={j[key]}
      put={(v) => put(key, v)}
    />
  );
  return (
    <div key={i} className="job">
      <div className="row between">
        <b>Role {i + 1}</b>
        {jobs.length > 1 && (
          <Action
            c="text"
            onClick={() => {
              if (!Object.values(j).some(Boolean) || window.confirm('Remove this role?'))
                change(jobs.filter((_, n) => i !== n));
            }}
          >
            Remove
          </Action>
        )}
      </div>
      <div className="pair">
        <RoleSearch
          error={fieldError?.field === 'title' ? fieldError.message : undefined}
          label="Job title"
          value={j.title}
          change={(title) => put('title', title)}
        />
        {inp('company', 'Company')}
      </div>
      <WorkDates
        key={jobs.length}
        index={i}
        value={j.dates}
        error={fieldError?.field === 'dates' ? fieldError.message : undefined}
        change={(dates) => put('dates', dates)}
      />
      {initial ? (
        <div className="workTask">
          <label htmlFor={id}>What did you do?</label>
          <textarea
            id={id}
            data-key={'position-' + i}
            aria-describedby={problem || cue ? id + '-hint' : undefined}
            aria-invalid={!!problem}
            rows={3}
            placeholder={
              choices.length
                ? 'Write a task or add one below. One per line.'
                : 'Enter a keyword or task.\nExample: Prepared weekly sales reports in Excel.'
            }
            value={j.lines}
            onChange={(event) => {
              remember(undefined);
              put('lines', event.target.value);
            }}
          />
          {problem ? (
            <p id={id + '-hint'} className="error" role="alert">
              {problem.message}
            </p>
          ) : cue ? (
            <p id={id + '-hint'} hidden>
              {matched
                ? 'Pick a task to replace “' + cue + '”, or continue with this keyword.'
                : 'You can continue with this keyword.'}
            </p>
          ) : null}
          {!!choices.length && !j.lines.trim() && <span className="pickIntro">Add tasks you actually did</span>}
          {!!choices.length && (
            <TaskPicks
              choices={choices}
              value={j.lines}
              choose={(task) => {
                const lines = j.lines.split('\n');
                if (problem) lines[problem.row] = task;
                const after = problem
                  ? lines.join('\n')
                  : matched || !j.lines.trim()
                    ? task
                    : j.lines.trimEnd() + '\n' + task;
                remember({ before: j.lines, after });
                put('lines', after);
              }}
            />
          )}
          {undo && undo.after === j.lines && (
            <Action
              c="text undoTask"
              onClick={() => {
                put('lines', undo.before);
                remember(undefined);
              }}
            >
              Undo last choice
            </Action>
          )}
        </div>
      ) : (
        inp('lines', 'What did you do?', 7, 'One responsibility or achievement per line')
      )}
    </div>
  );
}

export function TaskPicks({
  choices,
  value,
  choose,
}: {
  choices: string[];
  value: string;
  choose: (task: string) => void;
}) {
  const selected = value.split('\n').map((line) =>
    line
      .replace(/^\s*[•*-]?\s*/, '')
      .trim()
      .replace(/\.$/, '')
      .toLowerCase(),
  );
  return (
    <div className="taskPicks">
      {choices.map((task) => (
        <Action key={task} disabled={selected.includes(task.toLowerCase())} onClick={() => choose(task)}>
          {task}
        </Action>
      ))}
    </div>
  );
}
