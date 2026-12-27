import type { Metadata } from 'next';
import Link from 'next/link';
import { ScanGuide } from './ScanGuide';
import { FAQSchema } from '@/components/FAQ';
import { ResumeUpload } from '@/components/resume/ResumeUpload';
import { ScanIcon as Icon } from '@/components/resume/ScanIcon';
import { atsResources } from '@/lib/ats-resources';
import { siteUrl } from '@/lib/content';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { breadcrumbSchema, serializeStructuredData } from '@/lib/structured-data';
import './entry.css';

const path = '/ats-resume-checker';
const description =
  'Check your PDF or DOCX resume for structure and readability. Add a job description to spot missing skills and see which claims need stronger examples.';
export const metadata: Metadata = publicPageMetadata({
  title: 'Free ATS Resume Checker — Private Resume Review',
  description,
  path,
  image: 'ats',
});
const schema = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Free ATS Resume Checker',
  description,
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  url: siteUrl + path,
  offers: { '@type': 'Offer', price: '0.00', priceCurrency: 'USD', description: 'One free basic resume scan' },
};
const baseQuestions = [
  {
    q: 'Is this ATS resume checker free?',
    a: 'Your first basic scan is free. You can start without a career test or a payment card. If you already have a Resume Direction Pack, check the remaining credits shown above before starting a scan.',
  },
  {
    q: 'What does an applicant tracking system do?',
    a: 'An applicant tracking system (ATS) helps employers collect and organize applications. It may extract job titles, dates and skills into searchable fields. A recruiter can still review the original file, so keep your resume easy for people to read too.',
  },
  {
    q: 'Should I upload a PDF or a Word document?',
    a: 'Follow the employer’s instructions first. This checker accepts PDF and DOCX files up to 10 MB. You can also paste your resume to check the text without testing the original file layout. If you use a PDF, try selecting and copying its text. A scanned image of a resume may look fine but contain no readable text.',
  },
  {
    q: 'Do I need to paste a job description?',
    a: 'No. A general scan checks the document itself. To compare your resume against a specific opening, paste the responsibilities and qualifications from that posting before starting.',
  },
  {
    q: 'How can I improve my ATS resume score?',
    a: 'Start with any missing sections and check the order of the extracted text. Use short bullets with specific outcomes you can verify. Adding a long list of unrelated keywords won’t show how you used those skills.',
  },
  {
    q: 'Does a high score mean I’ll pass the employer’s screening?',
    a: 'No. The score describes resume structure. It is separate from the skills comparison. Neither predicts an interview or reproduces an employer’s private screening rules.',
  },
  {
    q: 'What happens to my resume after the check?',
    a: 'Your scan is private. Uploaded files are scheduled for deletion within 30 days. You can request deletion from My scans or the result page. A basic scan does not start AI tailoring or send an application to an employer.',
  },
  {
    q: 'What does the Resume Direction Pack include?',
    a: 'The standard pack includes four ATS scans, three tailoring uses and five PDF exports. These limits do not automatically reset. Check your workspace for your own remaining balance and existing versions.',
  },
] as const;
const checklist = [
  [
    'Use familiar headings',
    'Use headings such as Experience, Education and Skills. Keep each job title, employer and date range together so a reader can tell which achievements belong to which role.',
  ],
  [
    'Check the reading order',
    'Copy the text into a plain document. If columns run together or a phone number disappears, move important information into the main text and try a simpler layout.',
  ],
  [
    'Show where you used each skill',
    'A skills list can identify a tool. A work or project bullet can explain how you used it, what you produced and who benefited. Include a number only when you can verify it.',
  ],
  [
    'Compare the final file with the posting',
    'Check required qualifications first, then preferred skills. Use the employer’s wording where it accurately describes your work. Leave out tools or qualifications you do not have.',
  ],
] as const;

export default async function AtsResumeCheckerPage({
  searchParams,
}: {
  searchParams: Promise<{ target?: string }>;
}) {
  const questions = process.env.NEXT_PUBLIC_PRO_PREVIEW==='1' ? [
    {q:baseQuestions[0].q,a:'Your first guest scan is free and counts toward five scans per month after sign-in. You can check a resume without taking a career test.'},
    ...baseQuestions.slice(1,-1),
    {q:'What does Career Pro include?',a:'Career Pro renews at $19.99 per month until canceled. Each month includes 60 scans and 20 AI edits. Each original scan includes two rechecks. Existing one-time credits stay separate in your workspace.'}
  ] : baseQuestions;
  const targetId = String((await searchParams).target || '').slice(0, 180);
  return (
    <main id="main" className="ats-entry">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeStructuredData(schema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeStructuredData(
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'ATS Resume Checker', path },
            ]),
          ),
        }}
      />
      <section className="entry-hero" aria-labelledby="entry-heading">
        <div className="entry-shell">
          <div className="entry-intro">
            <h1 id="entry-heading">
              Free ATS Resume{' '}
              <span>
                Checker
                <svg aria-hidden="true" viewBox="0 0 200 15" preserveAspectRatio="none">
                  <path d="M3 9Q87 -6 196 8 Q203 12 195 13 Q94 5 5 14 Q-2 14 3 9" fill="#f47b2c" />
                </svg>
              </span>
            </h1>
            <p>
              <span className="ats-intro-first">Get your resume score and see what to fix first.</span>
              <span className="ats-intro-return">View your results and check your next steps.</span>
            </p>
          </div>
          <div className="entry-frame">
            <ResumeUpload targetId={targetId} key={targetId} />
          </div>
        </div>
      </section>
      <div className="entry-body">
        <ScanGuide />
        <section aria-label="Compare review modes">
          <h2>Should you add a job description?</h2>
          <div className="entry-columns">
            <div>
              <h3>Without a job description</h3>
              <p>
                Start here if you’re updating a general resume. Check whether the text can be read, review the
                structure and fix missing sections before choosing a role.
              </p>
            </div>
            <div>
              <h3>With a job description</h3>
              <p>
                Use this option for a specific opening. Compare the posting with your resume, review skills that
                need more detail and distinguish missing wording from missing experience.
              </p>
            </div>
          </div>
        </section>
        <section>
          <h2>How to make your resume easier for an ATS to read</h2>
          <ol className="entry-columns" aria-label="ATS readability checklist">
            {checklist.map(([title, copy]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{copy}</p>
              </li>
            ))}
          </ol>
          <Link href="/resume-templates">
            Browse ATS-friendly resume templates <Icon name="ArrowRight" />
          </Link>
        </section>
        <section className="entry-columns" aria-label="Privacy and limits">
          <div>
            <h2>No made-up pass score</h2>
            <p>
              Every employer uses different screening rules. Use the feedback to decide what to clarify. Keep
              your work history accurate, even when a job posting asks for experience you don’t have.
            </p>
          </div>
          <div>
            <h2>Your files stay private</h2>
            <p>
              Your file uploads only when you start a scan. If you choose a separate AI rewrite, only selected
              resume passages and extracted requirement terms are sent to the official DeepSeek API. Raw files
              and contact-like lines are excluded. Read our <Link href="/privacy">privacy policy</Link> and{' '}
              <Link href="/ai-policy">AI policy</Link> for details about storage and processing.
            </p>
          </div>
        </section>
        <section>
          <h2>ATS resume checker questions</h2>
          {questions.map(({ q, a }) => (
            <details key={q}>
              <summary>
                {q}
                <Icon name="ChevronDown" />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <section>
          <h2>Solve the next resume question</h2>
          <div className="entry-guides">
            {atsResources.map((r) => (
              <Link key={r.slug} href={'/resources/ats-resumes/' + r.slug} prefetch={false}>
                {r.h1}
                <Icon name="ArrowUpRight" />
              </Link>
            ))}
          </div>
        </section>
        <div className="entry-end">
          <a href="#resume-upload" className="entry-cta">
            Check my resume <Icon name="ArrowRight" />
          </a>
          <Link href="/workspace?tab=resume">View my scans</Link>
        </div>
      </div>
      <FAQSchema items={questions} />
    </main>
  );
}
