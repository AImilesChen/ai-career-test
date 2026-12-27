import type { ReactNode } from 'react';
import type { ResumeScan } from '@/lib/resume-api';
import { ScoreDetails } from './FreeReview';
import { ScanIcon as Icon } from './ScanIcon';
import './report-blocks.css';

export function Overview({
  value,
  total = 100,
  label,
  title,
  description,
  children,
}: {
  value?: number;
  total?: number;
  label: ReactNode;
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  const pct = Math.max(0, Math.min(100, (100 * (value ?? 0)) / total));
  return (
    <section className="rvOverview rvPaper">
      <div className="rvRing" style={{ background: 'conic-gradient(var(--g) ' + pct + '%, #d1dfcc 0)' }}>
        <div>
          <strong>{value ?? '–'}</strong>
          {total === 100 ? '/ 100' : 'of ' + total}
        </div>
      </div>
      <div className="rvSummary">
        <div>
          <div className="rvLabel">{label}</div>
          <h2>{title}</h2>
        </div>
        <p>{description}</p>
      </div>
      <div className="rvActions">{children}</div>
    </section>
  );
}

export function CompareLines({
  left,
  right,
  before,
  after,
  action,
}: {
  left: string;
  right: string;
  before: ReactNode;
  after: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rvPair">
      {before && (
        <div>
          <b>{left}</b>
          <blockquote>{before}</blockquote>
        </div>
      )}
      {after && (
        <div className="rvGood">
          <div className="rvRow">
            <b>{right}</b>
            {action}
          </div>
          <div>{after}</div>
        </div>
      )}
    </div>
  );
}

const names: Record<string, string> = {
  contact: 'Contact information',
  work: 'Experience or projects',
  dates: 'Employment dates',
  actions: 'Specific actions',
  context: 'Purpose or outcome',
  distinct: 'Distinct contributions',
};
export function Breakdown({ scan, sample = false }: { scan: ResumeScan; sample?: boolean }) {
  const q = scan.quality;
  if (scan.rulesVersion !== 'ats-d-v4.0' || !scan.checks?.length)
    return (
      <section id="breakdown" className="rvSection rvPaper rvItem">
        <ScoreDetails scan={scan} />
      </section>
    );
  const context = scan.checks.find((x) => x.key === 'context');
  return (
    <section className="rvSection" id="breakdown">
      <h2>
        Score breakdown{typeof scan.diagnosticScore === 'number' && ' · ' + scan.diagnosticScore + '/100'}
      </h2>
      <div className="rvPaper rvItem">
        <div className="rvBars">
          {scan.checks.map(({ key, points, max }) => (
            <div key={key} data-gap={points < max}>
              <div className="rvRow">
                <strong>{names[key] || key}</strong>
                <b>
                  {points} / {max}
                </b>
              </div>
              <div className="rvTrack">
                <i style={{ width: Math.min(100, (100 * points) / (max || 1)) + '%' }} />
              </div>
            </div>
          ))}
        </div>
        {q && q.unique > 0 && context && context.points < context.max && (
          <p className="rvHint">
            <Icon name="LightBulb" />
            {q.purpose} of {q.unique} distinct statements describe a purpose or outcome.{' '}
            {sample
              ? 'The weekly update leaves out what the managers learned.'
              : 'For each remaining line, explain who used the work or what it helped them do.'}
          </p>
        )}
      </div>
      <p className="rvDisclaimer">
        This score measures resume structure. Each employer sets its own hiring criteria.
      </p>
    </section>
  );
}
