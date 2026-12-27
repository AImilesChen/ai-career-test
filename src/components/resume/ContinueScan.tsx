'use client';
import Link from 'next/link';
import { scanPath, type ScanAccess } from './ScanAccess';
import { ScanActions } from './ScanActions';
import { ScanIcon as Icon } from './ScanIcon';

const historyPath = '/workspace?tab=resume';
const login = '/v1/auth/google/start?return_to=%2Fats-resume-checker';

export function ContinueScan({ access }: { access: ScanAccess }) {
  const latest = access.scans[0];
  const original = latest.child ? access.scans.find((s) => s.id === latest.originalId) : latest;
  const left = original?.rechecks || 0;
  const compare = !!original?.canCompare;
  const available = left > 0 || compare;
  const guest = !access.signedIn && !access.paid;
  const next = guest
    ? login
    : access.paid
      ? access.member
        ? '/workspace?tab=membership'
        : historyPath
      : '/pricing';
  const label = guest
    ? 'Sign in for a new scan'
    : access.member
      ? 'Manage membership'
      : access.paid
        ? 'View my credits'
        : 'Compare plans';
  const reset =
    access.resets &&
    new Date(access.resets).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const note = guest
    ? '5 free scans per month when signed in, including your guest scan.'
    : reset
      ? 'No new scans left. Allowance resets ' + reset + ' UTC.'
      : 'No new scan credits left.';
  return (
    <section
      id="resume-upload"
      className="entry-form resume-again"
      aria-label="Continue your resume review"
      data-clarity-mask="true"
    >
      <div className="resume-recent">
        <div
          className="resume-mark"
          style={
            typeof latest.score === 'number'
              ? { background: 'conic-gradient(#006848 ' + latest.score + '%,#dfebdc 0)' }
              : undefined
          }
        >
          {typeof latest.score === 'number' ? (
            <>
              <strong>{latest.score}</strong>
              <small>/100</small>
            </>
          ) : (
            <Icon name="DocumentText" />
          )}
        </div>
        <div className="resume-file-title">
          <small>
            {latest.child ? 'Latest recheck' : 'Latest scan'}
            {latest.score !== undefined ? ' · Structure score' : ''}
          </small>
          <h2>{latest.fileName || 'Your resume review'}</h2>
          {latest.expires && (
            <span>
              Available until{' '}
              {new Date(latest.expires).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </span>
          )}
        </div>
        <div className="resume-links">
          <Link href={scanPath(latest.id)}>
            View {latest.child ? 'recheck' : 'results'} <Icon name="ArrowUpRight" />
          </Link>
          {latest.child && original && <Link href={scanPath(original.id)}>View original</Link>}
          <Link href={historyPath}>My scans</Link>
        </div>
      </div>
      {latest.child && original && available && (
        <div className="resume-context">
          Continuing with the original · {original.fileName || 'Original scan'}
          {!left ? ' · No rechecks left' : ''}
        </div>
      )}
      {original && available ? (
        <div className={'resume-tools' + (left && compare ? ' split' : '')}>
          <ScanActions
            key={original.id}
            compact
            originalId={original.id}
            compare={compare}
            left={left}
            attached={!!original.hasJob}
          />
        </div>
      ) : (
        <div className="resume-no-more">
          <h2>{original ? 'Ready to check a new resume?' : 'Your original scan is unavailable'}</h2>
          <p>
            {original ? 'No rechecks left for this resume. ' : ''}
            {note}
          </p>
          <Link className="entry-cta" href={next} prefetch={false}>
            {label} <Icon name="ArrowRight" />
          </Link>
        </div>
      )}
      {available && (
        <div className="resume-next">
          <Link href={next} prefetch={false}>
            {label}
          </Link>{' '}
          <span>{note}</span>
        </div>
      )}
      <a className="entry-example-link" href="#example">
        See a sample scan <Icon name="ArrowDown" />
      </a>
    </section>
  );
}
