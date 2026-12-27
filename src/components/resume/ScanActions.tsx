'use client';
import { useRef, useState } from 'react';
import { resumeApi, validateResumeFile } from '@/lib/resume-api';
import { scanPath } from './ScanAccess';
import { ScanIcon as Icon } from './ScanIcon';

type ActionProps = {
  originalId: string;
  compare: boolean;
  left: number;
  attached: boolean;
  compact?: boolean;
};
export function ScanActions({ originalId, compare, left, attached, compact = false }: ActionProps) {
  const [tool, setTool] = useState<'job' | 'revision'>();
  function toggle(next: 'job' | 'revision') {
    if (lock.current) return;
    setError('');
    setTool(tool === next ? undefined : next);
  }
  const [job, setJob] = useState(''),
    [busy, setBusy] = useState<'' | 'job' | 'revision'>(''),
    [error, setError] = useState('');
  const [file, setFile] = useState<File>();
  const keys = useRef({ job: '', revision: '' }),
    lock = useRef(false);
  async function start(kind: 'job' | 'revision') {
    if (lock.current || (kind === 'job' ? !compare || !job.trim() : !file || !left)) return;
    lock.current = true;
    setError('');
    setBusy(kind);
    try {
      const key = (keys.current[kind] ||= crypto.randomUUID());
      if (kind === 'job') {
        await resumeApi.addJobDescription(originalId, job, key);
        window.location.replace(scanPath(originalId) + '?compared=1#resume-evidence-map');
      } else if (file) {
        const next = await resumeApi.createScan(file, '', key, originalId);
        window.location.assign(scanPath(next.id));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not finish. Please try again.');
      lock.current = false;
      setBusy('');
    }
  }
  const cta = compact ? 'entry-cta' : 'cta';
  return (
    <>
      {compact && (
        <div className="resume-options">
          {compare && (
            <button
              type="button"
              disabled={!!busy}
              className="entry-cta"
              aria-controls="compare-job"
              aria-expanded={tool === 'job'}
              onClick={() => toggle('job')}
            >
              Add a job <Icon name="ArrowDown" />
            </button>
          )}
          {left > 0 && (
            <button
              type="button"
              disabled={!!busy}
              className="entry-cta"
              aria-controls="revision"
              aria-expanded={tool === 'revision'}
              onClick={() => toggle('revision')}
            >
              Recheck for free <Icon name="ArrowDown" />
            </button>
          )}
        </div>
      )}
      {compare && (
        <section
          hidden={compact && tool !== 'job'}
          id="compare-job"
          className={compact ? undefined : 'compare'}
        >
          <h2>{compact ? 'Compare the original with a job' : 'Compare with a job'}</h2>
          <p>Paste one job description to compare skills for free.</p>
          <textarea
            maxLength={50000}
            value={job}
            onChange={(e) => {
              keys.current.job = '';
              setJob(e.target.value);
              setError('');
            }}
            aria-label="Job description"
            placeholder="Paste responsibilities and qualifications here"
            rows={compact ? 4 : 5}
            disabled={!!busy}
          />
          <button
            type="button"
            className={cta}
            disabled={!job.trim() || !!busy}
            onClick={() => void start('job')}
          >
            {busy === 'job' ? 'Comparing…' : 'Compare skills for free'} <Icon name="ArrowRight" />
          </button>
        </section>
      )}
      {left > 0 && (
        <section hidden={compact && tool !== 'revision'} id="revision">
          <h2>{compact ? 'Recheck a revised resume' : 'Check your changes'}</h2>
          <p>
            {left} {left === 1 ? 'recheck' : 'rechecks'} left{attached ? ' for the same job' : ''}. No new
            scan credit needed.
          </p>
          <label className="filePick">
            <Icon name="DocumentText" />
            {file?.name || 'Choose revised PDF or DOCX'}
            <input
              type="file"
              disabled={!!busy}
              accept=".docx,.pdf"
              className="sr-only"
              onChange={(e) => {
                keys.current.revision = '';
                const f = e.target.files?.[0],
                  msg = f ? validateResumeFile(f) : '';
                setError(msg || '');
                setFile(msg ? undefined : f);
              }}
            />
          </label>
          {file && (
            <button type="button" className={cta} disabled={!!busy} onClick={() => void start('revision')}>
              {busy === 'revision' ? 'Checking…' : 'Recheck now'}
            </button>
          )}
        </section>
      )}
      {error && (
        <p className={compact ? 'entry-error' : ''} role="alert">
          {error}
        </p>
      )}
    </>
  );
}
