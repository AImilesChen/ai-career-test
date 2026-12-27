'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { resumeApi } from '@/lib/resume-api';
import { scanPath, type ScanAccess, type ScanSummary } from './ScanAccess';
import { ScanActions } from './ScanActions';
import { ScanIcon as Icon } from './ScanIcon';

const login = '/v1/auth/google/start?return_to=%2Fats-resume-checker';

type Controls = { access: ScanAccess; onDelete: (id: string) => void; disabled: boolean };
function ScanRow({ scan, manage, disabled }: { scan: ScanSummary; manage: () => void; disabled: boolean }) {
  return (
    <div className="ats-record">
      {typeof scan.score === 'number' ? (
        <span
          className="ats-ring"
          aria-label={`Resume structure score ${scan.score} out of 100`}
          style={{ background: `conic-gradient(var(--pine) ${scan.score}%,#dfeade 0)` }}
        >
          <b>{scan.score}</b>
        </span>
      ) : (
        <Icon name="DocumentText" />
      )}
      <div>
        <strong>{scan.fileName || 'Your resume'}</strong>
        <Link prefetch={false} href={scanPath(scan.id)}>
          View {scan.child ? 'recheck' : 'results'} <Icon name="ArrowUpRight" />
        </Link>
      </div>
      <button
        type="button"
        className="ats-icon"
        aria-label={`Manage ${scan.fileName || 'scan'}`}
        disabled={disabled}
        onClick={manage}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {[5, 12, 19].map((x) => (
            <circle key={x} cx={x} cy="12" r="2" />
          ))}
        </svg>
      </button>
    </div>
  );
}

export function ScanMenu({ access, onDelete, disabled, latest }: Controls & { latest?: ScanSummary }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [browsing, setBrowsing] = useState(false);
  const [record, setRecord] = useState<ScanSummary>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false),
    key = useRef('');
  function open(scan?: ScanSummary) {
    setBrowsing(!scan);
    setRecord(scan);
    setError('');
    setConfirm(false);
    key.current = '';
    dialog.current?.showModal();
  }
  async function remove() {
    if (!record || !confirm || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await resumeApi.deleteScan(record.id, (key.current ||= crypto.randomUUID()));
      if (result.scanId !== record.id) throw new Error('Refresh to check your scan history.');
      dialog.current?.close();
      onDelete(record.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not delete this scan. Try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (!access.scans.length) return null;
  return (
    <>
      {latest ? (
        <ScanRow scan={latest} manage={() => open(latest)} disabled={disabled} />
      ) : (
        <button type="button" disabled={disabled} className="ats-link" onClick={() => open()}>
          My scans{' '}
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M3 5v6h6M3 11a9 9 0 1 1 2 7M12 7v5l3 2" />
          </svg>
        </button>
      )}
      <dialog
        className="ats-dialog"
        aria-label={confirm ? 'Delete this scan?' : record ? 'Manage scan' : 'My scans'}
        ref={dialog}
        onClose={() => {
          setBrowsing(false);
          setRecord(undefined);
          setConfirm(false);
        }}
        onCancel={(e) => {
          if (lock.current) e.preventDefault();
        }}
        data-clarity-mask="true"
      >
        <button
          className="ats-icon"
          type="button"
          aria-label="Close"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          <Icon name="XMark" />
        </button>
        <h2>{confirm ? 'Delete this scan?' : record ? 'Manage scan' : 'My scans'}</h2>
        {record ? (
          <>
            <strong>{record.fileName || 'Resume'}</strong>
            {confirm ? (
              <>
                <p>
                  This permanently removes this scan, its edits and exports. It won’t restore a scan credit.
                </p>
                {error && (
                  <p className="entry-error" role="alert">
                    {error}
                  </p>
                )}
                <button type="button" className="entry-cta ats-danger" disabled={busy} onClick={remove}>
                  {busy ? 'Deleting…' : 'Delete scan'}
                </button>
                <button
                  type="button"
                  className="ats-cancel"
                  disabled={busy}
                  onClick={() => dialog.current?.close()}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                {record.expires && (
                  <p>Available until {new Date(record.expires).toLocaleDateString('en-US')}</p>
                )}
                <Link prefetch={false} href={scanPath(record.id)}>
                  View results <Icon name="ArrowUpRight" />
                </Link>
                <button
                  type="button"
                  className="ats-link ats-red"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setConfirm(true);
                    requestAnimationFrame(() =>
                      dialog.current?.querySelector<HTMLButtonElement>('.ats-cancel')?.focus(),
                    );
                  }}
                >
                  Delete scan
                </button>
              </>
            )}
          </>
        ) : (
          <>
            {browsing &&
              access.scans.map((scan) => (
                <ScanRow key={scan.id} scan={scan} manage={() => open(scan)} disabled={false} />
              ))}
            <Link prefetch={false} href="/workspace?tab=resume">
              Open workspace <Icon name="ArrowUpRight" />
            </Link>
          </>
        )}
      </dialog>
    </>
  );
}

export function ContinueScan({ access, onDelete }: { access: ScanAccess; onDelete: (id: string) => void }) {
  const latest = access.scans[0],
    original = latest.child ? access.scans.find((s) => s.id === latest.originalId) : latest;
  const left = original?.rechecks || 0,
    compare = !!original?.canCompare;
  const guest = !access.signedIn && !access.paid;
  const [busy, setBusy] = useState(false);
  const next = guest
    ? login
    : access.member
      ? '/workspace?tab=membership'
      : access.paid
        ? '/workspace?tab=resume'
        : '/pricing';
  const available = left > 0 || compare;
  const controls = { access, onDelete, disabled: busy };
  return (
    <div className="ats-return">
      <div className="ats-panel">
        <ScanMenu {...controls} latest={latest} />
        {latest.child && original && (
          <div className="ats-note">
            <Link prefetch={false} href={scanPath(original.id)}>
              View original
            </Link>{' '}
            · {original.fileName}
          </div>
        )}
        {original && available ? (
          <ScanActions
            compact
            key={original.id}
            originalId={original.id}
            left={left}
            compare={compare}
            attached={!!original.hasJob}
            onWorking={setBusy}
          />
        ) : (
          <div className="ats-limit">
            <h2>
              {guest
                ? 'Check another resume'
                : access.paid
                  ? 'No scans remaining'
                  : 'Free scans used this month'}
            </h2>
            <p>
              {guest
                ? 'Sign in for 5 free scans a month, including your guest scan.'
                : access.paid
                  ? 'Check your plan and access in your workspace.'
                  : 'Your free scans refresh next month.'}
            </p>
            <Link className="entry-cta" prefetch={false} href={next}>
              {guest ? 'Sign in for a new scan' : access.paid ? 'View my access' : 'Explore Career Pro'}{' '}
              <Icon name="ArrowRight" />
            </Link>
          </div>
        )}
      </div>
      <div className="ats-foot">
        {available && (
          <Link prefetch={false} href={next}>
            {guest ? 'Scan another resume' : access.paid ? 'View my access' : 'Explore Career Pro'}{' '}
            <Icon name="ArrowRight" />
          </Link>
        )}
        <ScanMenu {...controls} />
      </div>
    </div>
  );
}
