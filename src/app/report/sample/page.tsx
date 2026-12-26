/* eslint-disable @next/next/no-img-element -- local pre-sized artwork served by Workers Assets */
import Link from 'next/link';
import { publicPageMetadata } from '@/lib/seo-metadata';
import {
  articlePageSchema,
  breadcrumbSchema,
  absoluteUrl,
  serializeStructuredData,
} from '@/lib/structured-data';
import { roles } from './data';
import { Icon } from './Icon';
import { CareerMatches, ReportViewer, SampleActions, SampleHeader, Scores, TestLink } from './Interactive';
import './sample.css';

const title = 'Sample Career Test Report';
const description =
  'Read a sample career test report and compare five career matches. See how interests and work style shape the results, or open the full 25-page example PDF.';
const path = '/report/sample';
export const metadata = publicPageMetadata({
  title: title + ' & Results Example',
  path,
  description,
  image: 'career',
  type: 'article',
  withBrand: true,
});

const schema = [
  {
    ...articlePageSchema({ type: 'Report', headline: title, description, path }),
    inLanguage: 'en',
    image: absoluteUrl('/sample-career-report-preview.jpg'),
    encoding: {
      '@type': 'MediaObject',
      contentUrl: absoluteUrl('/sample-career-report.pdf'),
      encodingFormat: 'application/pdf',
    },
  },
  breadcrumbSchema([
    { name: 'AI Career Test', path: '/' },
    { name: title, path },
  ]),
];
const features = [
  '40-question career test',
  'Five career directions',
  'Interest and work style overview',
  'Detailed analysis of five careers',
  'Side-by-side career comparison',
  'Skill priorities and a 90-day plan',
  'Full report PDF',
];
const included = (
  <span className="yes" role="img" aria-label="Included">
    <Icon name="Check" />
  </span>
);

export default function SampleReportPage() {
  return (
    <div className="report-example">
      <script type="application/ld+json">{serializeStructuredData(schema)}</script>
      <SampleHeader />
      <main id="main">
        <div className="sr-hero">
          <div className="sr-wrap intro">
            <div className="pitch">
              <div className="kicker">
                <Icon name="BookOpen" /> <span>Full report preview</span>
              </div>
              <h1>
                Sample Career <br />
                Test{' '}
                <span className="under">
                  Report
                  <svg viewBox="0 0 234 23" preserveAspectRatio="none" aria-hidden="true">
                    <path
                      d="M3 17Q95 -9 230 12Q235 13 232 18Q231 20 225 19Q117 5 5 22Q1 22 3 17"
                      fill="#fa742c"
                    />
                  </svg>
                </span>
              </h1>
              <p className="lede">
                See why survey research tops this example, how it compares with four other careers, and what
                could change the decision.
              </p>
              <div className="sr-actions">
                <TestLink placement="hero" />
                <a href="/sample-career-report.pdf" target="_blank" rel="noopener" className="pdf textlink">
                  <Icon name="DocumentText" /> View Sample PDF
                </a>
              </div>
              <div className="trust">
                <Icon name="CheckCircle" /> Free results <i></i> <Icon name="Clock" /> About 10 min <i></i>{' '}
                <Icon name="User" /> No sign-up
              </div>
            </div>
            <div className="artbox">
              <div className="sr-stage">
                <div className="ground"></div>
                <a className="book" href="#preview" aria-label="Go to the sample report viewer">
                  <div className="sr-paper">
                    <div className="paperhead">
                      <b>
                        <img src="/home/mark.webp" alt="" />
                        AI Career Test
                      </b>
                      <span>SAMPLE</span>
                    </div>
                    <div className="papertitle">Your career direction</div>
                    <small>Personal career report</small>
                    <img
                      className="heroart"
                      fetchPriority="high"
                      src="/home/finder.webp"
                      alt="Illustrated cover of the sample career report"
                    />
                    <div className="ribbon">
                      <b>40</b> questions <i></i>
                      <b>5</b> matches <i></i>
                      <b>25</b> pages
                    </div>
                    <div className="papertoc">
                      <strong>Inside this report</strong>
                      <div>
                        <b>02</b>Your career direction
                      </div>
                      <div>
                        <b>03</b>Interests &amp; work style
                      </div>
                      <div>
                        <b>07</b>Career profiles
                      </div>
                    </div>
                  </div>
                </a>
                <a href="#matches" className="sr-float" aria-label="See the top match and four other careers">
                  <div className="tiny">
                    <Icon name="Sparkles" /> Top career match
                  </div>
                  <strong>{roles[0].title}</strong>
                  <div className="sr-score">
                    <b>{roles[0].score}</b>
                    <span>/100</span>
                  </div>
                  <Scores role={roles[0]} />
                </a>
                <svg
                  className="sun"
                  width="70"
                  height="63"
                  viewBox="0 0 70 63"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M8 28 17 5M26 38 52 14M36 53 64 47"
                    stroke="#ef792c"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>
          </div>
        </div>
        <div className="jump" role="navigation" aria-label="Sample report sections">
          <div className="sr-wrap jumpin">
            <a href="#matches">
              <Icon name="ChartBar" /> Matches
            </a>
            <a href="#compare">
              <Icon name="Scale" /> Comparison
            </a>
            <a href="#plan">
              <Icon name="CalendarDays" /> Next steps
            </a>
            <a href="#preview">
              <Icon name="BookOpen" /> PDF preview
            </a>
            <a href="#options">
              <Icon name="Squares2X2" /> Free vs. paid
            </a>
          </div>
        </div>
        <section id="matches" className="space sr-wrap">
          <div className="sr-eyebrow">Career test results example</div>
          <div className="sr-heading">
            <h2>Five career matches</h2>
            <div className="fiction">
              <Icon name="InformationCircle" /> Fictional profile
            </div>
          </div>
          <p className="sub">
            This person enjoys investigating questions and organizing evidence. Select a career to see where
            those interests could lead.
          </p>
          <CareerMatches />
        </section>
        <section className="sr-compare" id="compare">
          <div className="sr-wrap space">
            <div className="sr-eyebrow">Comparing career paths</div>
            <h2>What would you rather figure out?</h2>
            <p className="sub">
              Two careers can look equally promising on paper. The difference often comes down to the question
              you’d want to spend your day answering.
            </p>
            <div className="pair">
              <article>
                <div className="jobname">
                  <Icon name="ChatBubbleLeftRight" /> Survey Researchers
                </div>
                <h3>“Did the way we asked the question change the answer?”</h3>
                <p>
                  A survey shows that fewer people are satisfied with a service. Before recommending a change,
                  you check whether the wording, sample or timing was different this year.
                </p>
                <b>Choose this direction if</b>
                <p>
                  You enjoy finding out how evidence was collected and making the next measurement more
                  reliable.
                </p>
              </article>
              <article>
                <div className="jobname">
                  <Icon name="AdjustmentsHorizontal" /> Operations Research Analysts
                </div>
                <h3>“How can we serve more people with the staff we have?”</h3>
                <p>
                  Demand has increased, but the budget is fixed. You compare schedules, check which limits
                  matter and explain what each option would mean for waiting times.
                </p>
                <b>Choose this direction if</b>
                <p>
                  You enjoy turning a real constraint into a model and weighing the consequences of different
                  decisions.
                </p>
              </article>
            </div>
            <div className="take">
              <Icon name="LightBulb" />{' '}
              <p>
                <strong>What the three-point gap leaves open</strong> Look for the first decision a junior
                analyst actually owns. Revising a questionnaire and changing the constraints of a model can
                both be advertised as analytical work. Which decision would you be more curious to revisit
                after an unexpected result?
              </p>
            </div>
          </div>
        </section>
        <section id="plan" className="sr-wrap space sr-plan">
          <div>
            <div className="sr-eyebrow">A possible next step</div>
            <h2>
              From a shortlist <br />
              to a decision
            </h2>
            <p className="sub">
              Here’s how someone with these results could use the next three months. The timeline is flexible.
            </p>
            <img src="/home/compass.webp" loading="lazy" alt="" />
          </div>
          <ol>
            <li>
              <b>30 days</b>
              <h3>Narrow the options</h3>
              <p>
                Compare the responsibilities in a survey research opening with those in an operations research
                opening. Look for the verbs that describe the work itself. Designing questions, checking
                response quality and interpreting patterns point to a different day from modeling capacity or
                allocating resources.
              </p>
            </li>
            <li>
              <b>60 days</b>
              <h3>Check what the work requires</h3>
              <p>
                If survey design still interests you, check how often openings mention questionnaire testing
                and sampling. If most of the roles available to you focus on collection logistics, consider
                whether a research methods position would be closer to what drew you in.
              </p>
            </li>
            <li>
              <b>90 days</b>
              <h3>Decide what to pursue</h3>
              <p>
                Keep survey research as your direction if revising questions still sounds worthwhile after you
                account for data checks and follow-up. If deciding how to allocate resources consistently
                attracts you more, prioritize operations research and check its mathematical requirements.
              </p>
            </li>
          </ol>
        </section>

        <ReportViewer />
        <section className="sr-wrap space sr-options" id="options">
          <div className="sr-eyebrow">Choose your report</div>
          <h2>What’s free and what’s included?</h2>
          <p className="sub">
            Start with your free results. The full report goes deeper into the work, the trade-offs and how to
            choose between paths.
          </p>
          <div className="sr-table">
            <table>
              <thead>
                <tr>
                  <th>What you get</th>
                  <th>
                    Free results<span>$0</span>
                  </th>
                  <th>
                    Full report<span>$9.99</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {features.map((name, i) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{i < 3 ? included : <span aria-label="Not included">—</span>}</td>
                    <td>{included}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sr-actions">
            <TestLink placement="compare_plans" />
            <Link prefetch={false} href="/pricing" className="textlink">
              Compare all plans <Icon name="ArrowRight" />
            </Link>
          </div>
        </section>
        <section id="faq" className="sr-wrap space sr-faq">
          <div>
            <div className="sr-eyebrow">Frequently asked questions</div>
            <h2>Before you start</h2>
          </div>
          <div>
            <details>
              <summary>What does a career test report tell me?</summary>
              <p>
                It connects your answers to the work you might enjoy. In this example, a preference for
                investigating ideas and organizing information points toward survey research. The report also
                explains why you might prefer a different kind of analysis.
              </p>
            </details>
            <details>
              <summary>Why does this sample show five careers?</summary>
              <p>
                The assessment compares your answers with 878 US occupational profiles. When your interests
                are distinct, you’ll see five matches. If your answers don’t distinguish the options clearly,
                you’ll see five unranked examples to explore instead.
              </p>
            </details>
            <details>
              <summary>How should I interpret a match score of 96?</summary>
              <p>
                A score of 96 out of 100 means the work closely matches this sample profile on the three
                scoring dimensions. It does not mean a 96% chance of employment or satisfaction. Near ties are
                a reason to compare daily tasks.
              </p>
            </details>
            <details>
              <summary>Can I read the sample without creating an account?</summary>
              <p>
                Yes. You can explore every career on this page and download the complete example for free. The
                profile is fictional, and no one’s private assessment is shown.
              </p>
            </details>
            <details>
              <summary>Will my own career assessment report look like this?</summary>
              <p>
                The full report follows the same visual format. Your results, recommendations and length
                depend on your answers. Values and AI preferences help explain choices but do not change your
                career ranking.
              </p>
            </details>
            <details>
              <summary>Do I have to pay to see my results?</summary>
              <p>
                No. Take the 40-question career test and see your free results first. If you want more detail,
                the full report is an optional one-time purchase for $9.99. You can read it online or download
                a private PDF.
              </p>
            </details>
          </div>
        </section>
        <section className="sr-finish">
          <div className="sr-wrap">
            <h2>Which careers fit you?</h2>
            <p>Answer 40 questions and see your own results in about 10 minutes.</p>
            <TestLink placement="bottom" />
            <Link prefetch={false} className="sr-back" href="/workspace">
              Already taken the test? View your results <Icon name="ArrowUpRight" />
            </Link>
          </div>
        </section>
      </main>
      <SampleActions />
    </div>
  );
}
