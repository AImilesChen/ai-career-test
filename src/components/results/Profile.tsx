import type { AssessmentResult } from '@/lib/api';
import { Icon } from './Icon';
import { type Model, capitalize, interests, valid } from './model';
function pos(i: number, r: number) {
  const angle = (i * Math.PI) / 3;
  return { x: 146 + Math.sin(angle) * r, y: 146 - Math.cos(angle) * r };
}
export function Profile({ model, data }: { model: Model; data: AssessmentResult }) {
  const { dims, sorted } = model;
  function points(radius?: number) {
    return interests
      .map((k, i) => {
        const p = pos(i, radius ?? dims[k] * 1.11);
        return p.x + ',' + p.y;
      })
      .join(' ');
  }
  const scores = Object.entries(data.totals || {}).filter(([, v]) => valid(v));
  if (!sorted.length)
    return (
      <section id="profile" className="wrap accessBox">
        <h2>Your saved profile</h2>
        {scores.length ? (
          <div className="legacyScores">
            {scores.map(([k, v]) => (
              <div key={k}>
                {capitalize(k)}
                <strong>{Math.round(v)}%</strong>
              </div>
            ))}
          </div>
        ) : (
          <p>Interest scores were not stored with this result.</p>
        )}
        <p>Your original assessment has been preserved. No missing scores have been estimated.</p>
      </section>
    );
  return (
    <section id="profile" className="wrap">
      <div className="profiletop">
        <div className="bio">
          <div className="resultLabel">
            <i />
            Your interest profile
          </div>
          <h2>{model.profile}</h2>
          <p>{model.bio}</p>
        </div>
        <div className="portrait">
          <div id="radar">
            <svg
              viewBox="0 0 292 292"
              role="img"
              aria-label="Six interests. Scores out of 100 listed alongside."
            >
              {[22, 44, 66, 88, 111].map((r) => (
                <polygon key={r} points={points(r)} fill="none" stroke="#bccfbb" strokeWidth="1.25" />
              ))}
              {interests.map((k, i) => (
                <g key={k}>
                  <line x1={146} y1={146} x2={pos(i, 111).x} y2={pos(i, 111).y} stroke="#bccfbb" />
                  <text
                    x={pos(i, 132).x}
                    y={pos(i, 132).y + 6}
                    fill="#0a4736"
                    fontSize="17"
                    fontWeight="800"
                    textAnchor="middle"
                  >
                    {k[0].toUpperCase()}
                  </text>
                </g>
              ))}
              <polygon
                points={points()}
                fill="#0b946849"
                stroke="#006447"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              {interests.map((k, i) => (
                <circle
                  key={k}
                  cx={pos(i, dims[k] * 1.11).x}
                  cy={pos(i, dims[k] * 1.11).y}
                  r="5.4"
                  fill="#f48239"
                  stroke="#fff"
                  strokeWidth="2"
                />
              ))}
            </svg>
          </div>
          <ol id="legend" className={model.limited ? 'neutral' : ''}>
            {(model.limited ? interests : sorted).map((k) => (
              <li key={k}>
                <span>{k[0].toUpperCase()}</span>
                {capitalize(k)}
                <b>{dims[k]}</b>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="traits">
        {model.traits.map(([name, title, copy]) => (
          <div key={name}>
            <Icon name={name} />
            <h3>{title}</h3>
            <p>{copy}</p>
          </div>
        ))}
      </div>
      {!model.modern && scores.length > 0 && (
        <details className="included">
          <summary>
            Original assessment scores <Icon name="ChevronDown" />
          </summary>
          <div className="legacyScores">
            {scores.map(([k, v]) => (
              <div key={k}>
                {capitalize(k)}
                <strong>{Math.round(v)}%</strong>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
