import type { ResumeScan } from '@/lib/resume-api';
export function ScoreDetails({ scan }: { scan: ResumeScan }) {
  const facts = scan.structure;
  if (!facts) return <p>Only the original score is available for this scan.</p>;
  if (scan.rulesVersion === 'ats-d-v4.0') {
    const q = scan.quality;
    const titles: Record<string, string> = {
      contact: 'Email or phone',
      work: 'Experience or projects',
      dates: 'Dates in work history',
      actions: 'Specific actions',
      context: 'Purpose or outcome',
      distinct: 'Distinct contributions',
    };
    return (
      <section className="scanNext" id="sample">
        <h2>How you scored {scan.diagnosticScore}</h2>
        <p>
          These checks cover organization and evidence in your text. Job requirements are checked separately.
        </p>
        <div className="auditGrid">
          {scan.checks?.map((check) => (
            <article key={check.key}>
              <strong>
                {titles[check.key] || check.key}
                <span>
                  {check.points}/{check.max}
                </span>
              </strong>
              {q && check.key === 'actions' && (
                <p>
                  {q.examples} of {q.unique} distinct statements describe actions.
                </p>
              )}
              {q && check.key === 'context' && (
                <p>
                  {q.purpose} of {q.unique} describe a purpose or outcome. Numbers are optional.
                </p>
              )}
              {q && check.key === 'distinct' && <p>{q.duplicates} repeated statements detected.</p>}
            </article>
          ))}
        </div>
        {!!q?.listedOnly.length && <p>Listed without a clear work example: {q.listedOnly.join(', ')}.</p>}
      </section>
    );
  }
  const metrics =
    facts &&
    ([
      [
        'Sections',
        facts.sections.length * 8,
        facts.sections.join(' · ') || 'No standard headings found',
        'Each recognized heading adds 8 points. Use only relevant sections.',
      ],
      [
        'Email',
        facts.email ? 8 : 0,
        facts.email ? 'Detected' : 'Not detected',
        facts.email
          ? 'Confirm the address is current.'
          : 'Put your email in the main text, outside images and headers.',
      ],
      [
        'Bullet points',
        Math.min(12, 2 * facts.bullets),
        String(facts.bullets) + ' detected',
        !facts.bullets
          ? 'Use a standard list for distinct contributions, if applicable.'
          : 'Each bullet adds 2 points up to 12. Only add distinct contributions.',
      ],
      [
        'Numeric signals',
        Math.min(12, 4 * facts.numbers),
        String(facts.numbers) + ' detected',
        'Each %, dollar amount or multiple like 2x adds 4 points, up to 12. Keep only figures you can verify.',
      ],
    ] as const);
  return (
    <div className="scanNext" id="sample">
      {facts && metrics && (
        <section>
          <h2>How you scored {scan.diagnosticScore}</h2>
          <p>
            35 starting points plus the checks below, capped at 100. This measures structure, not your chances
            of getting hired.
          </p>
          <div className="auditGrid">
            {metrics.map(([name, points, detail, advice]) => (
              <article key={name}>
                <strong>
                  {name}
                  <span>+{points}</span>
                </strong>
                <b>{detail}</b>
                <p>{advice}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
