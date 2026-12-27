import Link from 'next/link';
import { publicPageMetadata } from '@/lib/seo-metadata';
import { StartPanel } from '@/components/builder/StartPanel';
import { Sample } from '@/components/builder/Shared';
import '@/components/builder/builder.css';

export const metadata = publicPageMetadata({
  title: 'Free Resume Builder – Edit & Download a PDF',
  description:
    'Import a PDF or DOCX, or start with a blank resume. Edit your experience, preview your changes, and download a free PDF without signing up.',
  path: '/resume-builder',
  image: 'brand',
  withBrand: true,
});

export default function ResumeBuilder() {
  return (
    <main id="main" className="rb">
      <script type="application/ld+json">{JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Free Resume Builder',
        url: 'https://aicareertest.work/resume-builder',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        featureList: ['PDF and DOCX import', 'Live resume preview', 'Three free templates', 'Free PDF download'],
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      })}</script>
      <section className="hero">
        <div className="wrap">
          <h1>
            Free Resume <span className="stroke">Builder</span>
          </h1>
          <p className="sub">
            Start from scratch or import your resume. Edit it, preview each change, and download a PDF without signing
            up.
          </p>
          <StartPanel>
            <svg className="art" viewBox="0 0 124 96" aria-hidden="true">
              <ellipse cx="62" cy="87" rx="44" ry="5" fill="#d2dfc9" />
              <g stroke="#08593e" strokeLinejoin="round" strokeWidth="2.2">
                <rect x="25" y="21" width="49" height="64" rx="5" transform="rotate(-12 49 51)" fill="#afd0ab" />
                <g transform="rotate(7 65 45)">
                  <rect x="41" y="8" width="53" height="72" rx="5" fill="#fffefa" />
                  <circle cx="55" cy="24" r="6" fill="#f69455" stroke="none" />
                  <path
                    d="M67 21h18m-18 6h13M51 39h33M51 47h28M51 55h19M51 63h17"
                    strokeWidth="3"
                    strokeLinecap="round"
                    opacity=".77"
                  />
                </g>
                <circle cx="86" cy="68" r="15" stroke="#fffefa" strokeWidth="3" fill="#006848" />
                <path d="m79 68 5 5 9-11" stroke="white" fill="none" strokeWidth="3" />
                <path d="m24 15-4-8m81 16 8-7m-6 16 10-2" stroke="#f47b2c" strokeLinecap="round" strokeWidth="3" />
              </g>
            </svg>
          </StartPanel>
        </div>
      </section>
      <section className="guide steps">
        <div className="wrap">
          <h2>How to build a resume in three steps</h2>
          <div className="three">
            <article>
              <div className="demo d1">
                <div className="drop">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5" />
                  </svg>{' '}
                  <b>Import resume</b>
                  <small>PDF or DOCX</small>
                </div>
              </div>
              <h3>
                <span>1</span>Start with what you have
              </h3>
              <p>
                Already have a resume? Import a PDF or DOCX file, or paste your text. If you’re starting fresh, choose a
                blank resume. Add the name, email address, and phone number you want employers to use. You can leave out
                your street address.
              </p>
            </article>
            <article>
              <div className="demo d2">
                <div className="fake">
                  <strong>
                    <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                      <path strokeWidth="1.8" d="M3 7h18v14H3zM8 7V3h8v4M3 12q9 4 18 0M12 13v3" />
                    </svg>{' '}
                    Work experience
                  </strong>
                  <div>
                    Data Analyst<i></i>
                  </div>
                  <div>Alder Market</div>
                </div>
              </div>
              <h3>
                <span>2</span>Add the experience that fits the job
              </h3>
              <p>
                Read the job posting and pick a task you’ve done before. In your experience section, describe what you
                did, how you did it, and what changed. If you’re applying for your first job, start with a class
                project, internship, or volunteer role. Give the project a name and make your contribution clear.
              </p>
            </article>
            <article>
              <div className="demo d3">
                <div className="fake row">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="M5 2h9l5 5v15H5zM14 2v6h5M8 12h8M8 16h6" />
                  </svg>{' '}
                  <b>Maya-Chen.pdf</b>{' '}
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="m4 12 5 5L20 5" />
                  </svg>
                </div>
                <span className="btn">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="M12 3v13m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4" />
                  </svg>{' '}
                  Download PDF
                </span>
              </div>
              <h3>
                <span>3</span>Check the page and download
              </h3>
              <p>
                Preview the whole document. Look for a job title left alone at the bottom of a page or a date pushed
                onto the next line. Download the PDF and open it once before you send it. Give the file a name you’ll
                recognize when you return to the application.
              </p>
            </article>
          </div>
        </div>
      </section>
      <section className="guide tint">
        <div className="wrap">
          <div className="two">
            <div>
              <h2>How to edit an existing PDF or Word resume</h2>
              <p>
                Keep a copy of the original file. When you import a resume, the builder places the text into editable
                sections. Your new template controls the layout, so spacing and columns may look different.
              </p>
              <p>
                Check the first and last line of each job. A two-column PDF can put a skill beside the wrong employer or
                move a project into Education. Compare the imported text with the original before you remove anything.
              </p>
              <p>
                If you can’t select any words in your PDF, it may be a scanned image. Try the original Word document or
                paste the text from an editable copy. You can also enter a section by hand and preview it before adding
                the rest.
              </p>
              <Link className="link" href="/workspace/resumes/new?start=import">
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path strokeWidth="1.8" d="M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5" />
                </svg>{' '}
                Import resume
              </Link>
            </div>
            <div className="compare">
              <div className="beforeafter">
                <small>Imported text</small>
                <b>Work experience</b>
                <span>UX Designer · Plum</span>
                <mark>Figma, Sketch</mark>
                <span>Built 34 prototypes.</span>
              </div>
              <div className="beforeafter fixed">
                <small>
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="m4 12 5 5L20 5" />
                  </svg>{' '}
                  After review
                </small>
                <b>Work experience</b>
                <span>UX Designer · Plum</span>
                <span>Built 34 prototypes.</span>
                <b>Skills</b>
                <mark>Figma, Sketch</mark>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="guide samples">
        <div className="wrap">
          <h2>Which resume template should you use?</h2>
          <p>
            Compare the same resume in three free layouts. Check how each one handles your longest job title and your
            most detailed project.
          </p>
          <div className="three">
            <article>
              <Link className="thumb" href="/workspace/resumes/new?template=classic" aria-label="Start with Classic">
                <Sample theme="classic" />
              </Link>
              <div className="row split">
                <h3>Classic</h3>
                <Link href="/workspace/resumes/new?template=classic" className="link">
                  Use template{' '}
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="M4 12h16m-7-7 7 7-7 7" />
                  </svg>
                </Link>
              </div>
              <p>
                Centered headings and dark text give this layout a traditional look. Try it first for a resume with
                several employers.
              </p>
            </article>
            <article>
              <Link className="thumb" href="/workspace/resumes/new?template=modern" aria-label="Start with Modern">
                <Sample theme="modern" />
              </Link>
              <div className="row split">
                <h3>Modern</h3>
                <Link href="/workspace/resumes/new?template=modern" className="link">
                  Use template{' '}
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="M4 12h16m-7-7 7 7-7 7" />
                  </svg>
                </Link>
              </div>
              <p>
                A green accent and more room across the page give long lines extra space. Check whether a job title fits
                beside the employer’s name.
              </p>
            </article>
            <article>
              <Link className="thumb" href="/workspace/resumes/new?template=minimal" aria-label="Start with Minimal">
                <Sample theme="minimal" />
              </Link>
              <div className="row split">
                <h3>Minimal</h3>
                <Link href="/workspace/resumes/new?template=minimal" className="link">
                  Use template{' '}
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="M4 12h16m-7-7 7 7-7 7" />
                  </svg>
                </Link>
              </div>
              <p>
                Wider margins and muted headings leave more space around the text. Try this layout if you have a short
                work history or a few focused projects.
              </p>
            </article>
          </div>
          <Link className="btn white" href="/resume-templates">
            Browse all 12 resume templates{' '}
            <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
              <path strokeWidth="1.8" d="M4 12h16m-7-7 7 7-7 7" />
            </svg>
          </Link>
        </div>
      </section>
      <section className="guide tint">
        <div className="wrap">
          <div className="two">
            <div className="examples">
              <div>
                <small>Original</small>Created Excel forecasts for seasonal demand.
              </div>
              <div>
                <small>
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="m4 12 5 5L20 5" />
                  </svg>{' '}
                  Edited
                </small>
                Forecasted seasonal demand in Excel.
              </div>
              <p>
                The shorter version puts the forecasting work first and keeps the tool in the sentence. It gives a
                hiring manager the same facts in fewer words.
              </p>
            </div>
            <div>
              <h2>How to improve a resume bullet</h2>
              <p>Here’s a line from Maya’s sample data analyst resume.</p>
              <p>Now look at another line from the same resume.</p>
              <blockquote>Shared weekly findings with regional managers.</blockquote>
              <p>
                The audience and timing are clear. The subject is missing. Look back at one of those updates. Was it
                about sales, inventory, or something else? Add the topic you actually reported. If you know what the
                managers did with the information, include that decision too.
              </p>
              <p>
                You can make these changes yourself. If you use a paid AI edit, compare the suggestion with your
                original and check every number, tool, and claim before accepting it.
              </p>
            </div>
          </div>
        </div>
      </section>
      <section className="guide scoreSec">
        <div className="wrap">
          <div className="two">
            <div>
              <h2>Check your resume against a job description</h2>
              <p>
                A clear resume can still leave an employer’s question unanswered. In our sample check, Maya’s resume
                scored 96 out of 100 for structure. When we compared it with a data analyst posting, her experience
                supported three of the four required technical skills we checked.
              </p>
              <p>
                Her resume connects SQL to a 25% reduction in reporting time, Power BI to inventory dashboards, and
                Excel to forecasting. Python appears only in her skills list.
              </p>
              <p>
                If Maya used Python on a project, she could describe the data she worked with and the task she
                completed. If she didn’t, adding the word again wouldn’t give the employer any more evidence.
              </p>
              <p>
                Use the <Link href="/ats-resume-checker">free ATS resume checker</Link> to compare your own examples
                with a posting. The <Link href="/resources/ats-resumes/ats-resume-score">structure score</Link> and
                skill comparison measure different things. Neither predicts whether you’ll get an interview.
              </p>
              <Link className="btn" href="/ats-resume-checker">
                Check my resume{' '}
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path strokeWidth="1.8" d="M4 12h16m-7-7 7 7-7 7" />
                </svg>
              </Link>
            </div>
            <div className="score">
              <div className="row">
                <div className="circle">
                  96<small>/100</small>
                </div>
                <div>
                  <small>Sample · Data Analyst</small>
                  <h3>Strong structure</h3>
                  <Link href="/resources/ats-resumes/ats-resume-score">Score breakdown ↗</Link>
                </div>
              </div>
              <h3>3 of 4 skills have work examples</h3>
              <div className="bars"></div>
              <div className="row split">
                <b>SQL</b>
                <span className="row">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="m4 12 5 5L20 5" />
                  </svg>{' '}
                  Supported
                </span>
              </div>
              <div className="row split">
                <b>Power BI</b>
                <span className="row">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="m4 12 5 5L20 5" />
                  </svg>{' '}
                  Supported
                </span>
              </div>
              <div className="row split">
                <b>Excel</b>
                <span className="row">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path strokeWidth="1.8" d="m4 12 5 5L20 5" />
                  </svg>{' '}
                  Supported
                </span>
              </div>
              <div className="row split">
                <b>Python</b>
                <mark>Needs an example</mark>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="guide tint pricing">
        <div className="wrap">
          <div className="row split">
            <div>
              <h2>What can I download for free?</h2>
              <p>
                You can edit your resume and download a watermark-free PDF in Classic, Modern, or Minimal. You don’t
                need an account for that download. Sign in if you want to save a resume online.
              </p>
              <p>
                Need an editable Word file or a different layout? Word export and all 12 templates are included with the
                Full Career Report and Career Pro. You can switch back to a free template without retyping your resume.
              </p>
            </div>
            <Link className="btn white" href="/pricing">
              Compare plans{' '}
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M4 12h16m-7-7 7 7-7 7" />
              </svg>
            </Link>
          </div>
        </div>
      </section>
      <section className="guide faq">
        <div className="wrap">
          <h2>Frequently asked questions</h2>
          <details open>
            <summary>
              Can I build a resume without work experience?{' '}
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M12 4v16M4 12h16" />
              </svg>
            </summary>
            <p>
              Yes. Start with education and one project. State the problem, what you contributed, and what you
              delivered. If you worked on a team, identify the part you handled. A short, specific example is more
              useful than an empty employment section.
            </p>
          </details>
          <details>
            <summary>
              How long should my resume be?{' '}
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M12 4v16M4 12h16" />
              </svg>
            </summary>
            <p>
              Try one page if your most relevant work fits comfortably. Use a second page when it adds experience that
              helps explain your fit. Before shrinking the type, remove repeated tasks and older details that don’t
              relate to the role.
            </p>
          </details>
          <details>
            <summary>
              Should I send a PDF or a Word document?{' '}
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M12 4v16M4 12h16" />
              </svg>
            </summary>
            <p>
              Follow the employer’s instructions first. If either format is accepted, a PDF keeps the layout you
              reviewed. A Word document is useful when a recruiter asks for an editable copy. Open the final file to
              check the page breaks and links.
            </p>
          </details>
          <details>
            <summary>
              Can I use the same resume for different jobs?{' '}
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M12 4v16M4 12h16" />
              </svg>
            </summary>
            <p>
              Keep a master copy. For each application, compare the posting with your experience and move the most
              relevant examples higher. Save the new file under a different name so you can see exactly what you sent.
            </p>
          </details>
          <details>
            <summary>
              Do I need to take the career test first?{' '}
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M12 4v16M4 12h16" />
              </svg>
            </summary>
            <p>
              No. You can start with a blank resume or import one right away. If you’re still deciding which roles to
              pursue, the <Link href="/test">free career test</Link> can help you explore options.
            </p>
          </details>
          <details>
            <summary>
              Will my resume be saved if I close the page?{' '}
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M12 4v16M4 12h16" />
              </svg>
            </summary>
            <p>
              If you’re working as a guest, download your PDF before leaving. To continue editing later, sign in and
              save your draft. Check the date shown beside the saved resume to see how long it will be available.
            </p>
          </details>
        </div>
      </section>
      <section className="guide end">
        <div className="wrap">
          <h2>Ready to build your resume?</h2>
          <p>Start with a blank page or bring in a resume you already have.</p>
          <div className="row">
            <Link className="btn" href="/workspace/resumes/new">
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M12 4v16M4 12h16" />
              </svg>{' '}
              Start my resume
            </Link>
            <Link className="btn white" href="/workspace/resumes/new?start=import">
              <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                <path strokeWidth="1.8" d="M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5" />
              </svg>{' '}
              Import resume
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
