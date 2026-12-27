import Link from 'next/link';
import { ScanIcon as Icon } from '@/components/resume/ScanIcon';
import { SkillExamples, EditExample } from './Example';
import './guide.css';

export function ScanGuide() {
  return (
    <div className="rvPage rvGuide">
      <section id="walkthrough" aria-labelledby="walk-title">
        <h2 id="walk-title">How to use the ATS resume checker</h2>
        <div className="rvSteps">
          <figure>
            <div>
              <div className="rvMini">
                <b>
                  <Icon name="DocumentText" /> Resume.docx
                </b>
                <div className="rvTrack">
                  <i />
                </div>
                <span>
                  <Icon name="Check" /> Ready to scan
                </span>
              </div>
            </div>
            <figcaption>
              <h3>1. Add your resume</h3>
              <p>
                Upload a PDF or DOCX, or paste the text. Check that you can select and copy the words. A photo
                of a resume can lose important details during text extraction.
              </p>
            </figcaption>
          </figure>
          <figure>
            <div>
              <div className="rvMini">
                <b>Data Analyst</b>
                <div className="rvRow">
                  <span>✓ SQL</span>
                  <span>✓ Excel</span>
                </div>
                <strong>Python · Needs detail</strong>
              </div>
            </div>
            <figcaption>
              <h3>2. Add a job if you have one</h3>
              <p>
                Compare your resume with a job description by pasting the responsibilities and qualifications.
                Skip this step for a general review of your structure and writing.
              </p>
            </figcaption>
          </figure>
          <figure>
            <div>
              <div className="rvMini rvRow">
                <div className="rvRing">
                  <div>
                    <strong>96</strong>/ 100
                  </div>
                </div>
                <div>
                  <b>Structure</b>
                  <span>1 area to fix</span>
                </div>
              </div>
            </div>
            <figcaption>
              <h3>3. Start with one edit</h3>
              <p>
                Read the original line beside its suggestion. Check each claim, update your file and run a
                recheck to see which structural checks changed.
              </p>
            </figcaption>
          </figure>
        </div>
      </section>
      <section id="example" aria-labelledby="sample-heading">
        <h2 id="sample-heading">What does an ATS resume score mean?</h2>
        <p>
          An applicant tracking system (ATS) helps employers organize applications. Our score looks at six
          signals in the text we can read, including dates, actions and the purpose of your work. A high score
          can’t predict an interview.
        </p>
        <div className="rvPaper rvItem">
          <div className="rvRow">
            <h3>Example · Data Analyst</h3>
            <Link href="/ats-resume-checker/sample">
              View sample report <Icon name="ArrowRight" />
            </Link>
          </div>
          <SkillExamples />
          <p className="rvHint">
            <Icon name="LightBulb" />
            This example scores 96/100 for structure. It still lacks a work example for Python, one of four
            required skills in the posting.
          </p>
        </div>
      </section>
      <section>
        <h2>How to improve a resume bullet</h2>
        <p>
          Lead with the task and keep the tool close to the result. Both lines below contain the same facts. A
          reviewer looking for SQL can spot it sooner in the second version.
        </p>
        <EditExample />
        <p>
          No reliable number? Describe what you delivered and who used it. A dashboard for weekly inventory
          reviews is more informative than “helped with reports.”
        </p>
      </section>
    </div>
  );
}
