import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { TrackedLink } from '@/components/TrackedLink';
import { FAQSchema } from '@/components/FAQ';
import { CareerLibrary } from '@/components/home/Interactive';
import { FitBars, InterestChart, ReportSheets, sample, top } from '@/components/home/Sample';
import { HomeTools } from '@/components/home/HomeTools';
import { Icon } from '@/components/home/Icon';
import { homeFaq } from '@/components/home/questions';
import { questions, choices } from '@/lib/questions';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { serializeStructuredData, webApplicationSchema } from '@/lib/structured-data';
import './career-home.css';

const description =
  'Take a free career test in about 10 minutes. Discover your top 5 career matches based on your interests, work style and skills. No sign-up needed.';
export const metadata: Metadata = publicPageMetadata({
  title: 'Free Career Test – Find Your Top 5 Career Matches',
  description,
  path: '/',
  image: 'career',
});
const app = webApplicationSchema({
  name: 'Free Career Test',
  description,
  path: '/',
  offer: {
    price: '0.00',
    priceCurrency: 'USD',
    description: 'Free 40-question assessment and five career matches',
  },
});
function StartTest({ placement }: { placement: 'home_hero' | 'home_footer' }) {
  return (
    <TrackedLink
      data-consent-focus={placement === 'home_hero' ? true : undefined}
      className="cta"
      href="/test"
      prefetch={placement === 'home_hero' ? undefined : false}
      analyticsEvent="navigation_click"
      analyticsProperties={{ destination: '/test', placement }}
    >
      Start Free Career Test <Icon name="ArrowRight" />
    </TrackedLink>
  );
}
export default function Home() {
  return (
    <main id="main" className="career-home">
      <script type="application/ld+json">{serializeStructuredData(app)}</script>
      <FAQSchema items={homeFaq} />

      <section className="hero" aria-labelledby="home-title">
        <div className="wrap lead">
          <div className="intro">
            <h1 id="home-title">
              Free{' '}
              <span>
                Career
                <svg viewBox="0 0 255 20" preserveAspectRatio="none" aria-hidden="true">
                  <path fill="#f47729" d="M3 13Q101 -10 246 10Q261 15 249 17Q114 3 5 19Q-1 19 3 13Z" />
                </svg>
              </span>{' '}
              Test
            </h1>
            <p>Discover your top 5 career matches based on your interests, skills and work style.</p>
            <StartTest placement="home_hero" />
            <ul className="facts">
              <li>
                <Icon name="ClipboardDocumentCheck" />
                {questions.length} questions
              </li>
              <li>
                <Icon name="Clock" />
                About 10 min
              </li>
              <li>
                <Icon name="User" />
                No sign-up
              </li>
            </ul>
          </div>
          <figure className="result" aria-label="Example career match">
            <svg className="rays" viewBox="0 0 60 60" aria-hidden="true">
              <path
                d="M9 27L19 4M24 35L46 15M34 48L55 43"
                stroke="#f18a39"
                strokeWidth="5"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
            <div className="resultTop">
              <div>
                <span className="tag">Sample result</span>
                <h2>{top.title}</h2>
                <div className="home-fit-score">
                  <b>{top.matchScore}</b>
                  <strong>/100</strong> <span>fit score</span>
                </div>
              </div>
              <Image
                unoptimized
                priority
                src="/home/research.webp"
                width={820}
                height={516}
                alt="A researcher interviewing a participant"
              />
            </div>
            <div className="bars">
              <FitBars />
            </div>
            <div className="fit">
              <Icon name="LightBulb" />
              <p>
                <b>Why it fits</b>You enjoy testing ideas and looking for patterns in information.
              </p>
            </div>
          </figure>
        </div>
      </section>
      <section className="discover pad" id="discover">
        <div className="wrap">
          <div className="center">
            <span className="kicker">Sample insights</span>
            <h2>What you’ll discover</h2>
            <p className="discover-intro">
              Which jobs would let you spend more time doing what you enjoy? See how a preference for solving
              puzzles and organizing information shapes these sample career test results.
            </p>
          </div>
          <div className="three">
            <article>
              <div className="visual profile">
                <InterestChart />
                <div>
                  <small>Top interests</small>
                  <b>Investigative</b>
                  <b>Conventional</b>
                </div>
              </div>
              <h3>Your career personality</h3>
              <p>
                The two strongest interests in this example are Investigative and Conventional. Someone with
                that combination might enjoy tracing an unexpected finding back to the original records and
                figuring out what happened.
              </p>
            </article>
            <article>
              <div className="visual rank">
                <ol>
                  {sample.careerMatches.map((match) => (
                    <li key={match.title}>
                      <span>{match.title}</span>
                      <b>{match.matchScore}</b>
                    </li>
                  ))}
                </ol>
              </div>
              <h3>Your top 5 career matches</h3>
              <p>
                A research analyst might study customer feedback. An operations analyst might compare ways to
                use limited resources. Both jobs involve analysis. The difference is the kind of question
                you’d spend your day answering.
              </p>
            </article>
            <article>
              <div className="visual skills">
                <div>
                  <Icon name="MagnifyingGlass" />
                  <span>Analyzing information</span>
                </div>
                <div>
                  <Icon name="ChatBubbleLeftRight" />
                  <span>Explaining ideas</span>
                </div>
                <div>
                  <Icon name="ComputerDesktop" />
                  <span>Using digital tools</span>
                </div>
              </div>
              <h3>Your strengths</h3>
              <p>
                You might feel just as comfortable explaining a complex idea as you do working with numbers.
                In a research role, that combination can help you turn a spreadsheet full of responses into a
                recommendation people can use.
              </p>
            </article>
          </div>
        </div>
      </section>
      <section className="how pad" id="how">
        <div className="wrap split">
          <div>
            <span className="kicker">The assessment</span>
            <h2>How the career test works</h2>
            <ol className="steps">
              <li>
                <h3>Answer 40 questions</h3>
                <p>
                  When you{' '}
                  <Link prefetch={false} href="/resources/career-test/how-to-answer-career-test-questions">
                    answer the test questions
                  </Link>
                  , think about what you enjoy and how you usually work. You can enjoy an activity even if
                  you’ve never been paid to do it.
                </p>
              </li>
              <li>
                <h3>Get your free results</h3>
                <p>
                  See your strongest signal and five career matches with fit scores. Look for tasks the roles
                  have in common, especially when several of your scores are close.
                </p>
              </li>
              <li>
                <h3>Explore your options</h3>
                <p>
                  Look at what someone in each role actually does. Which parts sound satisfying enough to
                  repeat every week? Which would you rather leave to someone else?
                </p>
              </li>
            </ol>
          </div>
          <div className="sample">
            <Image unoptimized src="/home/compass.webp" width={140} height={102} alt="" />
            <span className="kicker plain">Sample question</span>
            <h3>{questions[20].text}</h3>
            <fieldset>
              <legend>How well does this describe you?</legend>
              {choices.map(({ value, label }) => (
                <label key={value}>
                  <input type="radio" name="example" value={value} />
                  {label}
                </label>
              ))}
            </fieldset>
            <small>Preview only. Your answer won’t be saved.</small>
          </div>
        </div>
      </section>
      <section className="science">
        <div className="wrap">
          <div>
            <span className="kicker">Behind your results</span>
            <h2>
              How we match you <br />
              with careers
            </h2>
            <p className="score-example">
              What does a {top.matchScore} out of 100 mean? In this sample, {top.title} ranks first. The
              person enjoys investigating problems and testing ideas through experiments. The score reflects
              how closely those preferences fit the work.
            </p>
            <Link prefetch={false} className="inline" href="/methodology">
              Read our methodology <Icon name="ArrowRight" />
            </Link>
          </div>
          <div className="evidence">
            <article>
              <Icon name="GlobeAmericas" />
              <div>
                <h3>Career profiles</h3>
                <p>
                  We compare your answers with ten career profiles and show the five closest matches. The
                  career library below includes other occupations you can explore independently.
                </p>
              </div>
            </article>
            <article>
              <Icon name="ChartPie" />
              <div>
                <h3>Six areas of interest</h3>
                <p>
                  The RIASEC model connects your interests to six kinds of activity. You might prefer building
                  things, investigating problems, creating something new, helping people, leading a group or
                  organizing information. Many careers combine several of these.
                </p>
              </div>
            </article>
            <article>
              <Icon name="AdjustmentsHorizontal" />
              <div>
                <h3>A score you can understand</h3>
                <p>
                  Interests account for 35% of the score. Work style and work values each contribute 20%,
                  self-rated skills 15% and AI readiness 10%. The work style questions draw on the Big Five
                  personality traits.
                </p>
              </div>
            </article>
          </div>
        </div>
      </section>
      <section className="careers pad" id="careers">
        <div className="wrap">
          <div className="sectionline">
            <div>
              <span className="kicker">Career library</span>
              <h2>Explore career paths</h2>
            </div>
            <Link prefetch={false} className="inline" href="/careers">
              Browse all careers <Icon name="ArrowRight" />
            </Link>
          </div>
          <p className="library-intro">
            Curious about healthcare but unsure about treating patients? Compare nursing, physical therapy and
            social work. Each field below includes four jobs with different day-to-day responsibilities.
          </p>
          <CareerLibrary />
        </div>
      </section>
      <section className="report pad" id="report">
        <div className="wrap split">
          <div>
            <span className="kicker">Full career report</span>
            <h2>
              Go beyond your <br />
              free career test
            </h2>
            <p>
              In the sample results, Data Analyst scores 89 and Operations Analyst scores 88. A data analyst
              might investigate why deliveries slowed last month. An operations analyst might compare
              schedules to reduce delays.
            </p>
            <p>
              When you{' '}
              <Link prefetch={false} href="/resources/career-test/how-to-interpret-career-test-results">
                compare your career test results
              </Link>
              , a one-point difference can be hard to interpret. The full report explains the trade-offs and
              where each path could take you.
            </p>
            <ul className="features">
              <li>
                <Icon name="CheckCircle" />
                Your interests and ideal work environment
              </li>
              <li>
                <Icon name="CheckCircle" />A closer look at your five best matches
              </li>
              <li>
                <Icon name="CheckCircle" />
                Skills to build and paths into each role
              </li>
            </ul>
            <TrackedLink
              className="outline"
              href="/report/sample"
              prefetch={false}
              analyticsEvent="navigation_click"
              analyticsProperties={{ destination: '/report/sample', placement: 'home_sample' }}
            >
              View Sample Report <Icon name="ArrowRight" />
            </TrackedLink>
            <small>
              Optional paid report · One-time purchase
              <br />A qualifying report purchase unlocks your personal plan.
            </small>
          </div>
          <ReportSheets />
        </div>
      </section>
      <section className="choices pad" id="choosing">
        <div className="wrap">
          <div className="center">
            <span className="kicker">Using your results</span>
            <h2>What career is right for me?</h2>
          </div>
          <div className="three">
            <article>
              <h3>Choosing a college major</h3>
              <p>
                Think about the part of a subject that keeps you interested. In biology, you might love
                comparing lab results, explaining a concept to a friend or learning how the body works. Those
                interests can lead toward research, education or healthcare.
              </p>
              <p>
                Compare the required courses for two majors with the activities you enjoyed most. Pay
                attention to how much time you’d spend in labs, in class discussions or working with people.
              </p>
            </article>
            <article>
              <h3>Finding your first job</h3>
              <p>
                A career match can point to a field even if the job title looks out of reach. If survey
                research appeals to you, look for openings such as research assistant or survey data
                assistant. Check whether the role involves analyzing answers or mainly contacting
                participants.
              </p>
              <p>
                If the analysis caught your attention, look for duties like checking data quality, comparing
                groups and writing summaries.
              </p>
            </article>
            <article>
              <h3>Making a career change</h3>
              <p>
                Separate the work you want to keep doing from the conditions you want to change. A teacher who
                loves explaining ideas but wants to spend less time managing a classroom might enjoy
                developing training materials.
              </p>
              <p>
                Compare the skills you already use with those in a job description. If most are familiar,
                check whether the remaining gaps require a new qualification or simply experience with a
                particular tool.
              </p>
            </article>
          </div>
        </div>
      </section>
      <section className="tool-directory pad" id="tools" aria-labelledby="tools-heading">
        <div className="wrap">
          <div className="sectionline">
            <h2 id="tools-heading">Career tools</h2>
            <Link className="inline" href="/workspace?tab=tools#career-toolkit" prefetch={false}>
              Open my toolkit <Icon name="ArrowRight" />
            </Link>
          </div>
          <p>
            Start with a free resume check, browse templates or review interview questions. Some tools require
            sign-in and a paid plan.
          </p>
          <HomeTools />
        </div>
      </section>
      <section className="faq pad" id="faq">
        <div className="wrap split">
          <div>
            <span className="kicker">Before you start</span>
            <h2>Career test FAQs</h2>
            <aside>
              <h3>Career test guides</h3>
              <Link prefetch={false} href="/resources/career-test/how-to-answer-career-test-questions">
                How to answer test questions <Icon name="ArrowUpRight" />
              </Link>
              <Link prefetch={false} href="/resources/career-test/how-to-interpret-career-test-results">
                How to read your results <Icon name="ArrowUpRight" />
              </Link>
              <Link prefetch={false} href="/resources/career-test/what-to-do-after-a-career-test">
                What to do after a career test <Icon name="ArrowUpRight" />
              </Link>
            </aside>
          </div>
          <div className="answers">
            {homeFaq.map(({ q, a }) => (
              <details key={q}>
                <summary>
                  {q}
                  <Icon name="Plus" />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="closing center">
        <div className="wrap">
          <h2>Which career fits you?</h2>
          <p>Find your top 5 matches in about 10 minutes.</p>
          <StartTest placement="home_footer" />
        </div>
      </section>
    </main>
  );
}
