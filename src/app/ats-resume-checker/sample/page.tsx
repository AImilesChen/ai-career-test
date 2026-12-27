import Link from 'next/link';
import Image from 'next/image';
import { FAQSchema } from '@/components/FAQ';
import { ScanIcon as Icon } from '@/components/resume/ScanIcon';
import { Breakdown, CompareLines, Overview } from '@/components/resume/ReportBlocks';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { breadcrumbSchema, serializeStructuredData } from '@/lib/structured-data';
import { ExampleSources } from './ExampleSources';
import { SkillExamples, EditExample } from '../Example';
import './sample.css';

const checker = '/ats-resume-checker';
const path = checker + '/sample';
export const metadata = publicPageMetadata({
  title: 'ATS Resume Example – Sample Score & Job Match Report',
  path,
  image: 'ats',
  description:
    'Explore a sample ATS resume scan with a 96/100 structure score, job requirements, missing skill evidence and a before-and-after resume edit.',
});
const faqs = [
  {
    q: 'Is 96 a passing ATS score?',
    a: 'There is no universal passing score. The six structure checks describe how clearly work history comes through. A job’s qualifications and evidence of relevant experience are assessed separately.',
  },
  {
    q: 'Why does a listed skill still need detail?',
    a: 'A list tells a reader that you know the name of a tool. A specific work example shows how you used it. The job in this example asks for Python data cleaning, which Maya’s resume does not demonstrate.',
  },
  {
    q: 'How should I use this example?',
    a: 'Check the requirements of your own job posting and read your bullets one at a time. Keep results you can verify, leave out unfamiliar tools and add the purpose of your work when it helps the reader.',
  },
];
const action = (
  <Link href={checker} className="primary">
    Check my resume <Icon name="ArrowRight" />
  </Link>
);
export default function SampleScan() {
  return (
    <main id="main" className="rvPage rvSample">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeStructuredData(
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'ATS Resume Checker', path: checker },
              { name: 'Sample scan', path },
            ]),
          ),
        }}
      />
      <div className="rvShell">
        <div className="rvSampleHead">
          <div>
            <div className="rvLabel">Sample report · Data Analyst</div>
            <h1>
              ATS resume <span>example</span>
            </h1>
            <p>
              See how a resume can score 96 for structure and still miss a job requirement. Maya and her
              application are fictional.
            </p>
            <ExampleSources />
          </div>
          <Image unoptimized width={225} height={118} alt="" src="/home/finder.webp" />
        </div>
        <Overview
          value={96}
          label="Structure score"
          title="Strong structure, one detail missing"
          description="Maya’s resume has four distinct examples. One leaves the reader wondering what the weekly update covered."
        >
          {action}
          <a href="#breakdown" className="link">
            Score breakdown <Icon name="ArrowDown" />
          </a>
        </Overview>
        <section className="rvSection">
          <h2>Why this resume scored 96</h2>
          <p>
            Maya lists a dated role, four distinct contributions and a way to contact her. The fourth bullet
            is the only one missing a clear purpose or outcome.
          </p>
          <div className="rvPaper rvItem">
            <h3>One line to revisit</h3>
            <CompareLines
              left="Maya’s resume"
              before={
                <>
                  Shared weekly <mark>findings</mark> with regional managers.
                </>
              }
              right="What a reader still needs"
              after="Which trend did the team review? What did the managers use the update for?"
            />
            <p>
              Maya can check her last update for the subject and the decision it informed. If the decision is
              unknown, naming the subject alone makes the line more useful.
            </p>
          </div>
        </section>
        <Breakdown
          sample
          scan={{
            id: 'sample',
            status: 'jd_mapped_result',
            diagnosticScore: 96,
            rulesVersion: 'ats-d-v4.0',
            quality: {
              unique: 4,
              examples: 4,
              duplicates: 0,
              purpose: 3,
              goals: 0,
              appliedSkills: ['sql', 'excel', 'power bi'],
              listedOnly: ['python'],
            },
            checks: [
              { key: 'contact', points: 20, max: 20 },
              { key: 'work', points: 20, max: 20 },
              { key: 'dates', points: 10, max: 10 },
              { key: 'actions', points: 25, max: 25 },
              { key: 'context', points: 11, max: 15 },
              { key: 'distinct', points: 10, max: 10 },
            ],
          }}
        />
        <section className="rvSection">
          <h2>Job match · 3 of 4 required skills</h2>
          <p>
            The posting asks for four tools. The checker looks for examples of each skill in context. Check
            the degree and duration of experience separately.
          </p>
          <div className="rvPaper">
            <div className="rvItem">
              <SkillExamples />
            </div>
            <div className="rvItem">
              <h3>Why Python needs another look</h3>
              <CompareLines
                left="Job posting"
                before={
                  <>
                    Proficiency in Python for <mark>data cleaning</mark>.
                  </>
                }
                right="Maya’s resume"
                after={
                  <>
                    SQL, Excel, Power BI, <mark>Python</mark>
                  </>
                }
              />
              <p>
                If Maya cleaned a dataset with Python, she can describe what was wrong and how she corrected
                it. The checker can’t infer that experience from a list.
              </p>
            </div>
          </div>
        </section>
        <section className="rvSection">
          <h2>Before and after a free recheck</h2>
          <p>
            A clearer opening can help a recruiter find SQL quickly. The tool and the measured result were
            already present, so the score stays the same.
          </p>
          <EditExample scored />
        </section>
        <div className="rvCall rvRow">
          <div>
            <h3>How does your resume compare?</h3>
            <p>Get your own structure score and writing suggestions.</p>
          </div>
          {action}
        </div>
        <section className="rvSection rvQuestions">
          <h2>Frequently asked questions</h2>
          {faqs.map(({ q, a }) => (
            <details key={q}>
              <summary>
                {q}
                <Icon name="ChevronDown" />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <FAQSchema items={faqs} />
      </div>
    </main>
  );
}
