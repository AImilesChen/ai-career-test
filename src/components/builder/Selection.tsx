import type { Draft } from '@/lib/builder-model';
import type { Signals } from '@/lib/builder-guide';
import { bullets, projectBlocks, type Proof, type Selection } from '@/lib/builder-path';

export function Pick({ base, choice, update }: { base: Draft; choice: Selection; update: (s: Selection) => void }) {
  const toggle = (key: string, label: string) => (
    <label className="gfSelect">
      <input
        type="checkbox"
        checked={!choice.omit.includes(key)}
        onChange={() =>
          update({
            ...choice,
            omit: choice.omit.includes(key) ? choice.omit.filter((x) => x !== key) : [...choice.omit, key],
          })
        }
      />
      {label}
    </label>
  );
  return (
    <details className="gfDetails">
      <summary>
        Choose experience & order {choice.omit.length > 0 ? ' · ' + choice.omit.length + ' hidden' : ''}
      </summary>
      <p>Hide items for this copy or move the strongest evidence up.</p>
      {base.jobs.map((j, i) => {
        if (!j.title && !j.lines && !j.company) return null;
        const rows = bullets(j.lines);
        const order = choice.order[i] || rows.map((_, k) => k);
        return (
          <section className="gfRole" key={i}>
            {toggle('role-' + i, [j.title, j.company, j.dates].filter(Boolean).join(' · ') || 'Experience ' + (i + 1))}
            {!choice.omit.includes('role-' + i) &&
              (rows.length ? (
                order.map((k, pos) => (
                  <div key={k}>
                    {toggle(i + '-' + k, rows[k].slice(2))}
                    {pos > 0 && (
                      <button
                        type="button"
                        aria-label={'Move up: ' + rows[k].slice(2)}
                        className="sq"
                        onClick={() => {
                          const next = [...order];
                          next.splice(pos, 1);
                          next.splice(pos - 1, 0, k);
                          update({ ...choice, order: { ...choice.order, [i]: next } });
                        }}
                      >
                        ↑
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <p>{j.lines}</p>
              ))}
          </section>
        );
      })}
      {base.projects && projectBlocks(base.projects).map((x, i) => <div key={i}>{toggle('project-' + i, x)}</div>)}
    </details>
  );
}
export function Criteria({
  d,
  s,
  proofs,
  change,
}: {
  d: Draft;
  s: Signals;
  proofs: Record<string, Proof>;
  change: (data: Record<string, Proof>) => void;
}) {
  const rows = s.criteria || [];
  return (
    <>
      {(['required', 'preferred', 'unspecified'] as const).map((importance) => {
        const items = rows
          .filter((c) => c.importance === importance)
          .sort((a, b) => Number(a.supported) - Number(b.supported));
        if (!items.length) return null;
        return (
          <section className="gfReq" key={importance}>
            <h3>
              {importance === 'required' ? 'Required' : importance === 'preferred' ? 'Preferred' : 'Also mentioned'}
            </h3>
            {items.map((item, i) => {
              const key = importance + '-' + item.term + '-' + i;
              const proof = proofs[key] || { text: '', destination: 'project' };
              const set = (patch: Partial<Proof>) => change({ ...proofs, [key]: { ...proof, ...patch } });
              return (
                <details className="gfDetails" key={key}>
                  <summary>
                    {display(item.term)}
                    <span className={item.supported ? '' : 'missing'}>
                      {item.kind !== 'skill'
                        ? 'Verify'
                        : item.supported
                          ? 'Supported'
                          : item.lines.length
                            ? 'Needs detail'
                            : 'No evidence'}
                    </span>
                  </summary>
                  <p>{item.reason}</p>
                  {item.lines.map((line, k) => (
                    <blockquote key={k}>{line}</blockquote>
                  ))}
                  {item.kind === 'skill' && !item.supported && (
                    <>
                      <label className="field">
                        Where did you use {display(item.term)}?
                        <select value={proof.destination} onChange={(e) => set({ destination: e.target.value })}>
                          <option value="project">Projects</option>
                          {d.jobs.map(
                            (j, k) =>
                              (j.title || j.lines) && (
                                <option value={String(k)} key={k}>
                                  {j.title || 'Role ' + (k + 1)} {j.company}
                                </option>
                              ),
                          )}
                        </select>
                      </label>
                      {proof.destination === 'project' && (
                        <label className="field">
                          Project name
                          <input
                            maxLength={130}
                            value={proof.projectName || ''}
                            placeholder="Name this project if you have others"
                            onChange={(e) => set({ projectName: e.target.value })}
                          />
                        </label>
                      )}
                      <label className="field">
                        Add an example (optional)
                        <input
                          placeholder="Only include work you actually did."
                          maxLength={450}
                          value={proof.text}
                          onChange={(e) => set({ text: e.target.value })}
                        />
                      </label>
                    </>
                  )}
                </details>
              );
            })}
          </section>
        );
      })}
    </>
  );
}

function display(term: string) {
  return (
    new Map([
      ['sql', 'SQL'],
      ['power bi', 'Power BI'],
      ['aws', 'AWS'],
      ['html', 'HTML'],
      ['css', 'CSS'],
      ['javascript', 'JavaScript'],
    ]).get(term) || term.replace(/^./, (x) => x.toUpperCase())
  );
}
