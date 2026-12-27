'use client';
import { useRef, useState } from 'react';
import { resumeApi, validateResumeFile } from '@/lib/resume-api';
import { ResumePicker, JobToggle } from './ResumePicker';
import { scanPath } from './ScanAccess';
import { ScanIcon as Icon } from './ScanIcon';

type ActionProps = {
  originalId: string;
  compare: boolean;
  left: number;
  attached: boolean;
  compact?: boolean;
  onWorking?: (busy: boolean) => void;
};
export function ScanActions({
  originalId,
  compare,
  left,
  attached,
  onWorking,
  compact = false,
}: ActionProps) {
  const [tool, setTool] = useState<'job' | 'revision'>();
  function toggle(next: 'job' | 'revision') {
    if (lock.current) return;
    setError('');
    setTool(tool === next ? undefined : next);
  }
  const [job, setJob] = useState(''),
    [busy, setBusy] = useState<'' | 'job' | 'revision'>(''),
    [error, setError] = useState('');
  const [saved, setSaved] = useState<{ id: string; message?: string }>();
  const reuseNotice = saved && (
    <p role="status">
      {saved.message} <a href={scanPath(saved.id)}>View saved review</a>
    </p>
  );
  const [file, setFile] = useState<File>();
  const keys = useRef({ job: '', revision: '' }),
    lock = useRef(false);
  async function start(kind: 'job' | 'revision') {
    if (lock.current || (kind === 'job' ? !compare || !job.trim() : !file || !left)) return;
    lock.current = true;
    setError('');
    setBusy(kind);
    onWorking?.(true);
    try {
      const key = (keys.current[kind] ||= crypto.randomUUID());
      if (kind === 'job') {
        await resumeApi.addJobDescription(originalId, job, key);
        window.location.replace(scanPath(originalId) + '?compared=1#resume-evidence-map');
      } else if (file) {
        const next = await resumeApi.createScan(file, '', key, originalId);
        if (next.reused) {
          setSaved(next);
          setFile(undefined);
          keys.current.revision = '';
          lock.current = false;
          setBusy('');
          onWorking?.(false);
          return;
        }
        window.location.assign(scanPath(next.id));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not finish. Please try again.');
      lock.current = false;
      setBusy('');
      onWorking?.(false);
    }
  }
  if (compact)
    return (
      <>
        {left > 0 && tool !== 'job' && (
          <section id="revision">
            <ResumePicker
              file={file}
              disabled={!!busy}
              left={left}
              attached={attached}
              onChange={(next, error) => {
                keys.current.revision = '';
                setSaved(undefined);
                setFile(next || undefined);
                setError(error);
              }}
            />
            {file && (
              <div className="ats-submit">
                <button
                  className="entry-cta"
                  type="button"
                  disabled={!!busy}
                  onClick={() => void start('revision')}
                >
                  {busy ? 'Checking…' : 'Recheck for free'} <Icon name="ArrowRight" />
                </button>
              </div>
            )}
          </section>
        )}
        {compare && !file && (
          <>
            <JobToggle compare open={tool === 'job'} toggle={() => toggle('job')} disabled={!!busy} />
            <section id="compare-job" hidden={tool !== 'job'}>
              <textarea
                maxLength={50000}
                disabled={!!busy}
                rows={5}
                aria-label="Job description"
                placeholder="Paste responsibilities and qualifications from the job posting…"
                value={job}
                onChange={(e) => {
                  keys.current.job = '';
                  setError('');
                  setJob(e.target.value);
                }}
              />
              <div className="ats-submit">
                <button
                  className="entry-cta"
                  type="button"
                  disabled={!!busy || !job.trim()}
                  onClick={() => void start('job')}
                >
                  {busy ? 'Comparing…' : 'Compare skills for free'} <Icon name="ArrowRight" />
                </button>
              </div>
            </section>
          </>
        )}
        {reuseNotice}
        {error && (
          <p className="entry-error" role="alert">
            {error}
          </p>
        )}
      </>
    );
  const cta = 'cta';
  return (
    <>
      {compare && (
        <section id="compare-job" className="compare">
          <h2>{'Compare with a job'}</h2>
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
            rows={5}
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
        <section id="revision">
          <h2>{'Check your changes'}</h2>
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
                setSaved(undefined);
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
      {reuseNotice}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
