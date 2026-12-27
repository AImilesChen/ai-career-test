/* eslint-disable @next/next/no-img-element -- local report artwork, pre-sized */
import { useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Icon } from './Icon';
import { type Model, type Role } from './model';

function Art({ role, index }: { role: Role; index: number }) {
  return role.art ? (
    <img src={role.art} data-id={role.art.includes('19-3022') ? '0' : undefined} alt="" />
  ) : (
    <span aria-hidden="true" className="fallback" data-color={index % 5}>
      <Icon name={role.icon} />
    </span>
  );
}
function cycle(e: KeyboardEvent<HTMLDivElement>) {
  if (
    !(e.target instanceof HTMLButtonElement) ||
    !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)
  )
    return;
  e.preventDefault();
  const group = Array.from(e.currentTarget.querySelectorAll('button'));
  const next =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? group.length - 1
        : (group.indexOf(e.target) + group.length + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1)) %
          group.length;
  group[next].focus();
  group[next].click();
}
function Compare({ model, first, close }: { model: Model; first: number; close: () => void }) {
  const [indices, set] = useState([first, first === 0 ? 1 : 0]);
  const pair = indices.map((i) => model.roles[i]);
  const [a, b] = pair;
  const difference = a.score !== null && b.score !== null ? Math.abs(a.score - b.score) : null;
  return (
    <>
      <div className="dialogtop">
        <h2 id="vs">Compare careers</h2>
        <button className="close" aria-label="Close comparison" onClick={close}>
          <Icon name="XMark" />
        </button>
      </div>
      <div className="dialogbody">
        <div className="selects">
          {indices.map((n, i) => (
            <label key={i}>
              <span>{i ? 'Second' : 'First'} career</span>
              <b>
                Change role <Icon name="ChevronDown" />
              </b>
              <select
                value={n}
                onChange={(e) => {
                  const choice = Number(e.target.value);
                  set(indices.map((v, j) => (i === j ? choice : v === choice ? n : v)));
                }}
              >
                {model.roles.map((r, j) => (
                  <option key={j} value={j}>
                    {r.title}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div aria-live="polite">
          <div className="vsrows">
            {pair.map((r, i) => (
              <div key={indices[i]}>
                <div className="vscard">
                  <Art role={r} index={indices[i]} />
                  <div className="lead">
                    <h3>{r.title}</h3>
                    {r.score !== null && (
                      <b>
                        {r.score}
                        <small>{model.unit}</small>
                      </b>
                    )}
                  </div>
                  {r.metrics.map(([name, v]) => (
                    <div className="value" key={name}>
                      {name}
                      <span className="meter">
                        <i style={{ width: v + '%' }} />
                      </span>
                      <strong>{v}</strong>
                    </div>
                  ))}
                </div>
                <h4>{r.question}</h4>
                <p>{r.focus}</p>
              </div>
            ))}
            <section>
              {pair.map((r, i) => (
                <div key={i}>
                  <b>{a.choose === b.choose ? 'Try this' : 'Consider this if'}</b>
                  <p>{a.choose === b.choose ? r.exercise : r.choose}</p>
                </div>
              ))}
            </section>
          </div>
          <p className="tie">
            <strong>
              {difference === null
                ? 'Compare the tasks'
                : difference === 0
                  ? 'Same score, different work'
                  : difference + ' point' + (difference === 1 ? '' : 's') + ' apart'}
            </strong>
            {a.test === b.test
              ? 'Which responsibility would you enjoy repeating each week? Check how much time each job actually gives you for that task.'
              : 'Which would you try first? ' +
                a.test.slice(0, -1) +
                ' or ' +
                b.test.charAt(0).toLowerCase() +
                b.test.slice(1, -1) +
                '?'}
          </p>
        </div>
      </div>
      <div className="dialogfoot">
        <button className="resultCta" onClick={close}>
          Back to my matches <Icon name="ArrowRight" />
        </button>
      </div>
    </>
  );
}
export function Matches({ model, completed }: { model: Model; completed: boolean }) {
  const { roles, limited, unit, modern, latest } = model;
  const [active, select] = useState(0),
    [tab, read] = useState(0),
    [expanded, toggle] = useState(false),
    [saving, save] = useState(false),
    [notice, notify] = useState('');
  const dialog = useRef<HTMLDialogElement>(null),
    strip = useRef<HTMLDivElement>(null);
  const r = roles[active];
  function choose(index: number) {
    const n = (index + roles.length) % roles.length;
    select(n);
    const list = strip.current,
      el = list?.children[n];
    if (list && el)
      list.scrollLeft += el.getBoundingClientRect().left - list.getBoundingClientRect().left - 18;
  }
  async function download() {
    save(true);
    notify('');
    try {
      const { saveSummary } = await import('./summary');
      await saveSummary(model);
      notify('Your one-page PDF is ready.');
    } catch {
      notify('Download failed. Try again or print this page.');
    } finally {
      save(false);
      setTimeout(() => notify(''), 3500);
    }
  }
  const label = limited ? 'Example' : 'Career';
  if (!r)
    return (
      <section className="wrap accessBox">
        <h1>Your saved result</h1>
        <p>
          This record has no saved career matches. Check your reports below or{' '}
          <Link href="/test">take a new test</Link>.
        </p>
      </section>
    );
  const tabs = [limited ? 'Explore' : 'Why it fits', 'Daily work', 'Try it out'];
  return (
    <section id="matches" data-testid="free-career-matches" className="wrap">
      <div className="matchIntro">
        <div>
          <div className="resultLabel">
            <i />
            Free results <em />
            {completed ? '40 questions completed' : 'Saved assessment'}
          </div>
          <h1>
            {limited ? 'Explore ' : 'Your career '}
            <span>
              {limited ? 'careers' : 'matches'}
              <svg viewBox="0 0 250 22" preserveAspectRatio="none" aria-hidden="true">
                <path fill="#ff792f" d="M3 15 Q106 -10 245 12 C251 13 251 21 244 20 Q112 2 5 21 Q0 22 3 15" />
              </svg>
            </span>
          </h1>
          <p>{model.intro}</p>
        </div>
        <div className="matchActions">
          <button className="plain" disabled={saving} onClick={download}>
            <Icon name="ArrowDownTray" /> {saving ? 'Preparing…' : 'Save summary'}
          </button>
          {roles.length > 1 && (
            <button
              className="resultCta"
              onClick={() => {
                dialog.current?.showModal();
                if (dialog.current) dialog.current.scrollTop = 0;
              }}
            >
              <Icon name="ArrowsRightLeft" />
              Compare careers
            </button>
          )}
        </div>
      </div>
      <div className="matchLayout">
        <div
          className="matchRoleButtons"
          ref={strip}
          role="group"
          aria-label="Explore careers"
          onKeyDown={cycle}
        >
          {roles.map((item, i) => (
            <button className="matchRole" key={i} aria-pressed={active === i} onClick={() => choose(i)}>
              <Art role={item} index={i} />
              <strong>{item.title}</strong>
              <b>
                {item.score !== null && (
                  <>
                    {item.score}
                    <span className="unit">{unit}</span>
                  </>
                )}
              </b>
              <Icon name="ChevronRight" />
            </button>
          ))}
        </div>
        {roles.length > 1 && (
          <div className="smallNav">
            <span>
              {label} {active + 1} of {roles.length}
            </span>
            <div id="dots">
              {roles.map((_, i) => (
                <i key={i} className={active === i ? 'on' : ''} />
              ))}
            </div>
            <button aria-label="Previous career" onClick={() => choose(active - 1)}>
              <Icon name="ChevronLeft" />
            </button>
            <button aria-label="Next career" onClick={() => choose(active + 1)}>
              <Icon name="ChevronRight" />
            </button>
          </div>
        )}
        <article className="matchDetail" aria-labelledby="selected">
          <div className="dhead">
            <div className="resultLabel">
              <Icon name="Briefcase" />
              {label} {active + 1} of {roles.length}
            </div>
            <h2 id="selected" aria-live="polite">
              {r.title}
            </h2>
          </div>
          <div className="visual">
            <Art role={r} index={active} />
            <div className="stats">
              {r.score !== null && (
                <div className="statsTop">
                  <strong>Match score</strong>
                  <span className="fitScore">
                    <b>{r.score}</b>
                    {unit}
                  </span>
                </div>
              )}
              {r.metrics.length > 0 ? (
                <div id="bars">
                  {r.metrics.map(([name, v]) => (
                    <div key={name}>
                      {name}
                      <span>
                        <i style={{ width: v + '%' }} />
                      </span>
                      <b>{v}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <p>
                  {limited
                    ? 'An example to explore, with no score or ranking.'
                    : r.score === null
                      ? 'Only the career direction was saved for this match.'
                      : 'Original score from your saved assessment.'}
                </p>
              )}
            </div>
          </div>
          <div className="matchTabs" role="tablist" aria-label="Career details" onKeyDown={cycle}>
            {tabs.map((name, i) => (
              <button
                id={'detail-' + i}
                role="tab"
                aria-selected={tab === i}
                tabIndex={tab === i ? 0 : -1}
                aria-controls="reading"
                key={name}
                onClick={() => read(i)}
              >
                {name}
              </button>
            ))}
          </div>
          <div id="reading" role="tabpanel" tabIndex={0} aria-labelledby={'detail-' + tab}>
            <p>{[r.fit, r.daily, r.exercise][tab]}</p>
            <div id="tip">
              <span>
                <Icon name="LightBulb" />
              </span>
              <p>
                <strong>{['Ask yourself', 'When reading job listings', 'After you try it'][tab]}</strong>
                {
                  [
                    r.check,
                    r.filter,
                    'Which part held your attention? Try a second career and compare how you felt.',
                  ][tab]
                }
              </p>
            </div>
            <Link className="plain" prefetch={false} href={'/workspace/resumes/new?role='+encodeURIComponent(r.title)}>Build a resume for this role <Icon name="ArrowRight"/></Link>
          </div>
        </article>
      </div>
      <div className="note">
        <p>
          <Icon name="InformationCircle" />
          <span>
            {limited
              ? 'These examples are not ranked.'
              : latest
                ? 'Matched against 878 occupations. Scores reflect fit, not hiring odds.'
                : 'Results use the scoring method in place when you finished your test.'}
          </span>
        </p>
        <button id="method" className="plain" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          How matching works <Icon name="ChevronDown" />
        </button>
      </div>
      <div className="formula" hidden={!expanded}>
        <p>
          {limited
            ? 'Your interest ratings were too similar or too low to support a ranking. Use these examples to compare activities.'
            : latest
              ? 'Interests account for 65% of each match, work style 20% and self-rated skills 15%. Values help you weigh options without changing the order. Close scores are a reason to compare everyday tasks.'
              : 'These are your original results. Missing scores have been left blank. Results from different test versions may use different scales.'}
        </p>
        <Link href="/methodology#data-sources">
          {modern ? 'O*NET data credits and scoring' : 'Current methodology'} <Icon name="ArrowUpRight" />
        </Link>
      </div>
      {roles.length > 1 && (
        <dialog
          id="pair"
          ref={dialog}
          aria-labelledby="vs"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            if (
              e.target === e.currentTarget &&
              (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
            )
              e.currentTarget.close();
          }}
        >
          <Compare key={active} model={model} first={active} close={() => dialog.current?.close()} />
        </dialog>
      )}
      {notice && (
        <div id="toast" role="status">
          {notice}
        </div>
      )}
    </section>
  );
}
