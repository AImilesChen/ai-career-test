import Image from 'next/image';
import { ScanIcon as Icon } from '@/components/resume/ScanIcon';

// This example mirrors the synthetic Data Analyst scan from the ATS benchmark.
// Keep the original findings separate from the hypothetical revision below.
const skills = [
  [
    'Python',
    'Needs detail',
    'Python appears in the skills list. No project or work bullet explains how the applicant used it.',
  ],
  [
    'SQL',
    'Supported',
    '“Reduced reporting time by 25% using SQL.” The sentence connects a tool to an outcome.',
  ],
  [
    'Excel',
    'Supported',
    '“Created Excel forecasts for seasonal demand.” This names the tool and what the analyst produced.',
  ],
  [
    'Power BI',
    'Supported',
    '“Built Power BI dashboards for weekly inventory reviews.” This gives the dashboard a clear purpose and a weekly schedule.',
  ],
  [
    'Tableau',
    'Not found',
    'The posting lists Tableau as preferred. It does not count toward the four required skills. Leave it out if you have never used it.',
  ],
] as const;

export function ScanGuide() {
  return (
    <>
      <section className="entry-demo" id="example" aria-labelledby="sample-heading">
        <div>
          <span className="guide-kicker">Sample scan · Data analyst</span>
          <h2 id="sample-heading">What this resume review checks</h2>
          <p>
            Imagine you’re applying for a data analyst role. Your resume earns 87 out of 100 for structure, yet
            one required skill still needs detail. How can both be true?
          </p>
          <p>
            The structure score checks for familiar sections, an email address, bullet points and measurable
            results. The job comparison looks for examples of the skills in the posting. A clear layout can’t
            tell a recruiter how you used Python.
          </p>
          <p>
            Open a skill to see which line supports it. Then follow the walkthrough to check your own resume.
          </p>
          <a href="#walkthrough">
            How to check your resume <Icon name="ArrowDown" />
          </a>
        </div>
        <article className="guide-report">
          <div className="entry-row">
            <div>
              <h3>Illustrative scan result</h3>
              <small>De-identified example · no employer score</small>
            </div>
            <Image src="/home/finder.webp" width={1729} height={910} unoptimized alt="" />
          </div>
          <div className="entry-row">
            <strong>Resume structure</strong>
            <b>
              87<small>/100</small>
            </b>
          </div>
          <div className="entry-meter" aria-hidden="true" />
          <p>3 of 4 required skills supported</p>
          {skills.map(([name, state, reason], i) => (
            <details key={name} open={i === 0}>
              <summary>
                <strong>{name}</strong>
                <span data-supported={state === 'Supported'}>{state}</span>
                <Icon name="ChevronDown" />
              </summary>
              <p>{reason}</p>
            </details>
          ))}
        </article>
      </section>
      <section id="walkthrough" aria-labelledby="walk-title">
        <span className="guide-kicker">Step-by-step guide</span>
        <h2 id="walk-title">How to use the ATS resume checker</h2>
        <div className="guide-step">
          <div>
            <h3>Check what the file actually says</h3>
            <p>
              Open the PDF or DOCX you plan to send. Copy one work experience entry into a plain text editor.
              Read it from top to bottom. Can you still tell which title, dates and accomplishments belong
              together?
            </p>
            <p>
              In the example, a skill from the sidebar interrupts the work history. Move the skills list below
              your experience and export the document again. If you can’t select any text, try exporting from
              the original document instead of uploading an image.
            </p>
            <p>Choose your resume above. You can still change the file before you start the scan.</p>
          </div>
          <figure className="guide-paper">
            <div className="guide-sheet">
              <div className="guide-name">
                <Icon name="DocumentText" /> Data Analyst <small>2023 – Present</small>
              </div>
              <div className="guide-bad">
                Alder Market <mark>Python</mark> · Inventory reviews
              </div>
              <div className="guide-cue">
                <Icon name="ArrowDown" /> Keep the role and employer together
              </div>
              <div className="guide-fixed">
                <strong>Data Analyst · Alder Market</strong>
                <br />
                Built Power BI dashboards for weekly inventory reviews.
              </div>
            </div>
            <figcaption>
              Reading order after copying text from a two-column resume. A misplaced skill can change the
              meaning of a line.
            </figcaption>
          </figure>
        </div>
        <div className="guide-step">
          <div>
            <h3>Compare your resume with a job description</h3>
            <p>
              Copy the role’s responsibilities and qualifications into the optional job description field. Keep
              headings like “Minimum qualifications” and “Preferred qualifications.” Skip the company
              introduction, benefits and application instructions.
            </p>
            <p>
              For this analyst opening, the employer requires four tools and would like a fifth. SQL, Excel and
              Power BI each appear in a work example. Python appears only in a list. The resume never mentions
              Tableau.
            </p>
            <p>
              Select <strong>Start private scan</strong> after checking your file and the displayed allowance.
              Review the required skills first. A missing preference may be less important than a required tool
              you’ve used but haven’t explained.
            </p>
          </div>
          <figure className="guide-paper">
            <div className="guide-sheet">
              <div className="guide-name">
                <Icon name="DocumentText" /> Job posting <small>Data Analyst</small>
              </div>
              <strong>Minimum qualifications</strong>
              <div className="guide-terms">
                <span>SQL</span>
                <span>Excel</span>
                <span>Power BI</span>
                <mark>Python</mark>
              </div>
              <strong>Preferred qualifications</strong>
              <div className="guide-terms">
                <span>Tableau</span>
              </div>
            </div>
            <figcaption>
              Three required tools have work examples. Python needs context. Tableau is optional.
            </figcaption>
          </figure>
        </div>
        <div className="guide-step">
          <div>
            <h3>Turn a flagged skill into a useful bullet</h3>
            <p>
              Go back to the line the checker flagged. Ask what you used the tool for, what changed and who used
              the result. You don’t need a percentage if you can describe a concrete task.
            </p>
            <p>
              Suppose you really did remove duplicate orders before a weekly review. The revised bullet shows
              the purpose of the Python work. Use this wording only if those facts describe your project.
            </p>
            <p>
              If you only used Python in a course, place that example under Projects or Education. If you
              haven’t used it, leave it out. A keyword match is never worth a claim you can’t explain in an
              interview.
            </p>
          </div>
          <figure className="guide-paper">
            <div className="guide-sheet">
              <small>Before · Skills list</small>
              <p>
                SQL, Excel, Power BI, <mark>Python</mark>
              </p>
              <div className="guide-cue">
                <Icon name="ArrowDown" /> Add the task and purpose
              </div>
              <small>After · Example project</small>
              <p>
                Used <b>Python</b> to remove duplicate orders from the sales file before the weekly inventory
                review.
              </p>
            </div>
            <figcaption>
              Example rewrite using hypothetical project details. The original scan cannot establish these
              facts.
            </figcaption>
          </figure>
        </div>
        <a href="#resume-upload">
          Back to the resume checker <Icon name="ArrowRight" />
        </a>
      </section>
    </>
  );
}
