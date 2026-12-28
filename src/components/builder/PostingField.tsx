import { useId, useState } from 'react';
import { Action, Modal } from './StudioControls';

const limit = 12000;

export function PostingField({
  value,
  change,
  error,
  optional,
}: {
  value: string;
  change: (value: string) => void;
  error?: string;
  optional?: boolean;
}) {
  const id = useId();
  const [expanded, expand] = useState(false);
  const title = optional ? 'Job description (optional)' : 'Job description';
  const hint = 'Paste the responsibilities and requirements from the job posting.';
  const count = value.length >= limit * 0.9 && (
    <span className="postingCount" role="status">
      {value.length >= limit ? 'Character limit reached' : limit - value.length === 1 ? '1 character left' : limit - value.length + ' characters left'}
    </span>
  );
  return (
    <div className="postingField">
      <div className="row between">
        <label htmlFor={id}>{title}</label>
        <Action c="text" n="expand" label="Expand job description" onClick={() => expand(true)}>
          Expand
        </Action>
      </div>
      <textarea
        id={id}
        rows={11}
        value={value}
        placeholder={hint}
        maxLength={limit}
        aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}
        onChange={(e) => change(e.target.value)}
      />
      {error && (
        <span id={id + '-error'} className="error" role="alert">
          {error}
        </span>
      )}
      {!expanded && count}
      {expanded && (
        <Modal title="Job description" big close={() => expand(false)}>
          <textarea
            aria-label="Full job description"
            value={value}
            rows={18}
            placeholder={hint}
            maxLength={limit}
            onChange={(e) => change(e.target.value)}
          />
          <div className="row postingDone">
            {count}
            <Action c="primary" n="check" onClick={() => expand(false)}>
              Done
            </Action>
          </div>
        </Modal>
      )}
    </div>
  );
}
