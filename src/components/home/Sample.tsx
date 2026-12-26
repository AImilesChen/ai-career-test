import Image from 'next/image';
import { score } from '@/lib/questions';
import { SampleBook } from './Interactive';

// Synthetic answers. Use the production scorer so the example reflects the live assessment.
const answers = [
  2, 5, 1, 2, 3, 4, 2, 3, 4, 4,
  3, 4, 5, 4, 4, 2, 5, 5, 5, 4,
  4, 2, 2, 2, 4, 2, 3, 5, 2, 2,
  1, 4, 4, 2, 4, 4, 4, 5, 3, 4,
];
export const sample = score(Object.fromEntries(answers.map((a, i) => [i + 1, a])));
export const top = sample.careerMatches[0];

export function FitBars() {
  return (
    <>
      {[
        ['Interests', top.interestFit],
        ['Work style', top.personalityFit],
        ['Skills', top.skillsFit],
      ].map(([label, v]) => (
        <div className="bar" key={label}>
          <span>{label}</span>
          <i aria-hidden="true">
            <b style={{ width: v + '%' }} />
          </i>
          <strong>{v}</strong>
        </div>
      ))}
    </>
  );
}

const { investigative, conventional, enterprising, artistic, social, realistic } = sample.riasec;
const values = [investigative, conventional, enterprising, artistic, social, realistic];
const point = (i: number, r: number) =>
  [107 + Math.sin((i * Math.PI) / 3) * r, 90 - Math.cos((i * Math.PI) / 3) * r].map(
    (x) => Math.round(x * 100) / 100,
  );
function polygon(radii: number[]) {
  return radii.map((v, i) => point(i, v).join(',')).join(' ');
}
export function InterestChart() {
  return (
    <svg
      className="radar"
      viewBox="0 0 214 180"
      role="img"
      aria-label="Sample interests led by investigative and conventional activities"
    >
      {[64, 48, 32, 16].map((n) => (
        <polygon key={n} fill="none" stroke="#cbd8ce" points={polygon(values.map(() => n))} />
      ))}
      {values.map((_, i) => (
        <path key={i} stroke="#cbd8ce" d={'M107 90 L' + point(i, 64).join(' ')} />
      ))}
      <polygon
        stroke="#087457"
        strokeWidth="2.5"
        fill="#5bb994"
        fillOpacity=".38"
        points={polygon(values.map((x) => x * 0.64))}
      />
      {['I', 'C', 'E', 'A', 'S', 'R'].map((s, i) => {
        const [x, y] = point(i, 80);
        const [a, b] = point(i, values[i] * 0.64);
        return (
          <g key={s}>
            <text x={x} y={y + 5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#154836">
              {s}
            </text>
            <circle cx={a} cy={b} r="3.7" fill={i < 2 ? '#ee792d' : '#087457'} />
          </g>
        );
      })}
    </svg>
  );
}

function Mark() {
  return (
    <span className="brand">
      <Image unoptimized src="/home/mark.webp" width={38} height={33} alt="" />
      AI Career Test
    </span>
  );
}
export function ReportSheets() {
  return (
    <SampleBook>
      <section className="sheet">
        <Mark />
        <small>Personal profile</small>
        <h2>Your career interests</h2>
        <div className="graphic">
          <InterestChart />
          <div>
            <h3>Investigative</h3>
            <p>{investigative} out of 100</p>
            <h3>Conventional</h3>
            <p>{conventional} out of 100</p>
          </div>
        </div>
        <h3>Curiosity with a sense of order</h3>
        <p>
          You enjoy checking ideas and keeping detailed records. In research, you can explore why people gave
          different answers, then go back to the records to check whether your explanation holds up.
        </p>
        <h3>Where you may feel most at home</h3>
        <p>
          Look for a team that gives you time to check the details and shows you how your findings helped
          improve a service.
        </p>
      </section>
      <section className="sheet">
        <Mark />
        <small>Career match</small>
        <h2>{top.title}</h2>
        <div className="graphic matchGraphic">
          <Image unoptimized src="/home/research.webp" width={820} height={516} alt="" />
          <div>
            <b>
              {top.matchScore}
              <small>/100</small>
            </b>
            <FitBars />
          </div>
        </div>
        <h3>Why this role suits you</h3>
        <p>
          You enjoy investigating patterns and care about helping your community. You could use those
          interests to find out whose needs a service is overlooking and what would make it more useful.
        </p>
        <h3>What to look for</h3>
        <p>
          Prioritize roles that involve designing questions and interpreting responses. Jobs focused on
          recruiting participants may leave less time for the analytical work you enjoy.
        </p>
      </section>
      <section className="sheet">
        <Mark />
        <small>Career planning</small>
        <h2>Where you could grow</h2>
        <Image unoptimized className="wide" src="/home/finder.webp" width={550} height={290} alt="" />
        <h3>Start close to the research</h3>
        <p>
          Look for a position where you can see why questions were chosen and how your findings influence a
          decision. A research assistant role with access to the design team could be a good start.
        </p>
        <h3>Develop a specialty</h3>
        <p>
          If improving the quality of evidence is what you enjoy, explore survey methods or sampling. If you
          care more about seeing services change, program evaluation may be a better fit.
        </p>
      </section>
    </SampleBook>
  );
}
