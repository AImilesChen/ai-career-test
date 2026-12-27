'use client';
import { useRef, useState } from 'react';
import { validateResumeFile } from '@/lib/resume-api';
import { ScanIcon as Icon } from './ScanIcon';

export function JobToggle({
  open,
  toggle,
  compare = false,
  filled = false,
  disabled = false,
}: {
  open: boolean;
  toggle: () => void;
  compare?: boolean;
  filled?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="ats-fold"
      disabled={disabled}
      aria-controls={compare ? 'compare-job' : 'target-field'}
      aria-expanded={open}
      onClick={toggle}
    >
      <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" fill="none" aria-hidden="true">
        <path d="M9 7V5q0-2 2-2h2q2 0 2 2v2M4 7h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2M2 10q10 6 20 0M12 12v3" />
      </svg>
      {compare ? 'Compare with a job' : filled ? 'Job description added' : 'Add a job description'}
      {!compare && !filled && <small>(optional)</small>}
      <Icon name="ChevronDown" />
    </button>
  );
}

type Props = {
  file?: File | null;
  disabled: boolean;
  left?: number;
  attached?: boolean;
  onChange: (file: File | null, error: string) => void;
  onPaste?: () => void;
};
export function ResumePicker({ file, disabled, left, attached, onChange, onPaste }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const revision = left !== undefined;
  function pick(files: FileList | null) {
    if (disabled || !files?.length) return;
    const selected = files[0];
    const error = files.length !== 1 ? 'Choose one resume at a time.' : validateResumeFile(selected);
    onChange(error ? null : selected, error || '');
    if (input.current) input.current.value = '';
  }
  return (
    <>
      <input
        type="file"
        hidden
        disabled={disabled}
        id={revision ? 'revised-file' : 'resume-file'}
        ref={input}
        aria-label={revision ? 'Choose revised PDF or DOCX' : 'Choose a PDF or DOCX'}
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={(e) => pick(e.target.files)}
      />
      {file ? (
        <div className="ats-picked">
          <Icon name="DocumentText" />
          <div>
            <strong>{file.name}</strong>
            <small>
              {Math.max(1, Math.ceil(file.size / 1024)).toLocaleString('en-US')} KB ·{' '}
              {revision ? 'Revised resume' : 'Ready to check'}
            </small>
          </div>
          <div className="ats-tools">
            <button
              type="button"
              disabled={disabled}
              className="ats-link"
              onClick={() => input.current?.click()}
            >
              Change file
            </button>
            <button
              className="ats-icon"
              type="button"
              disabled={disabled}
              aria-label="Remove file"
              onClick={() => {
                onChange(null, '');
                requestAnimationFrame(() => document.getElementById('ats-choose')?.focus());
              }}
            >
              <Icon name="XMark" />
            </button>
          </div>
        </div>
      ) : (
        <div
          className={'entry-drop' + (drag ? ' dragging' : '')}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            pick(e.dataTransfer.files);
          }}
        >
          <button
            type="button"
            id="ats-choose"
            className="ats-choose"
            disabled={disabled}
            onClick={() => input.current?.click()}
          >
            <svg className="entry-file-art" aria-hidden="true" viewBox="0 0 102 68" fill="none">
              <ellipse cx="50" cy="61" rx="35" ry="4" fill="#c1d6bf" />
              <g transform="rotate(-12 48 35)">
                <rect
                  x="20"
                  y="10"
                  width="42"
                  height="50"
                  rx="5"
                  fill="#b0d5bd"
                  stroke="#417e65"
                  strokeWidth="1.7"
                />
              </g>
              <g transform="rotate(7 53 35)">
                <rect
                  x="33"
                  y="5"
                  width="43"
                  height="55"
                  rx="5"
                  fill="#fffefa"
                  stroke="#165c43"
                  strokeWidth="2"
                />
                <circle cx="44" cy="18" r="5" fill="#ef985d" />
                <path
                  d="M54 16h14M54 21h9M41 31h27M41 38h27M41 45h18"
                  stroke="#458367"
                  strokeWidth="2.7"
                  strokeLinecap="round"
                />
              </g>
              <circle cx="73" cy="49" r="11" fill="#006848" stroke="#f2f8ee" strokeWidth="2" />
              <path
                d="m68 49 3.5 3.5 6-7"
                stroke="white"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M84 16l6-5m-3 11 7-1M18 7l3 5"
                stroke="#f47b2c"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            </svg>
            <span className="entry-cta">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 16V3m-6 6 6-6 6 6M4 15v4q0 2 2 2h12q2 0 2-2v-4" />
              </svg>
              {revision ? 'Upload revised resume' : 'Upload your resume'}
            </span>
          </button>
          {revision ? (
            <small>
              {left} free recheck{left === 1 ? '' : 's'} left{attached ? ' for the same job' : ''}
            </small>
          ) : (
            <small>
              <span>or drag and drop here · </span>PDF or DOCX, up to 10 MB
            </small>
          )}
          {onPaste && (
            <button type="button" className="ats-link" disabled={disabled} onClick={onPaste}>
              Paste resume text
            </button>
          )}
        </div>
      )}
    </>
  );
}
