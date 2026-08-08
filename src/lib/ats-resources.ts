export type AtsResourceSection = {
  heading: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
};

export type AtsResource = {
  slug: string;
  title: string;
  description: string;
  eyebrow: string;
  h1: string;
  intro: string;
  shortAnswer: string;
  sections: readonly AtsResourceSection[];
  faq: readonly { q: string; a: string }[];
  relatedSlugs: readonly string[];
};

export const atsResources = [
  {
    slug: 'what-is-an-ats-resume-checker',
    title: 'What Is an ATS Resume Checker? A Practical Guide',
    description: 'Learn what an ATS resume checker reviews, what its findings can show, and why no checker can guarantee an employer screening result.',
    eyebrow: 'ATS basics',
    h1: 'What Is an ATS Resume Checker?',
    intro: 'An ATS resume checker reviews resume text and structure for issues that may affect automated parsing or role alignment. A useful checker explains its evidence and limits instead of pretending to reproduce every employer system.',
    shortAnswer: 'An ATS resume checker is a preparation tool. It can flag readability, section structure, job-description language, and unsupported claims, but it cannot know an employer’s private configuration or guarantee that a resume will pass.',
    sections: [
      {
        heading: 'What an ATS does before a recruiter reviews applications',
        paragraphs: [
          'An applicant tracking system helps employers collect, organize, search, and move applications through a hiring workflow. Some systems parse resume text into fields such as work history, education, and skills. Recruiters may then search, filter, or review that information alongside the original document.',
          'There is no single parsing method, score, or hiring rule shared by every employer. Vendors differ, employers configure their workflows differently, and recruiters still interpret the application. That is why a checker should focus on observable document risks rather than claim access to a universal pass threshold.',
        ],
      },
      {
        heading: 'What a responsible ATS resume checker can review',
        paragraphs: ['A bounded review can help you inspect whether important information is available as readable text, whether common sections are recognizable, and whether a target job description uses truthful terminology that is missing from your resume.'],
        bullets: [
          'Readable text and a clear top-to-bottom reading order',
          'Familiar headings for experience, education, and skills',
          'Role-relevant words that are supported by your actual background',
          'Claims that are vague, ambiguous, or missing supporting evidence',
          'File and layout choices that deserve a manual check',
        ],
      },
      {
        heading: 'What the checker cannot know',
        paragraphs: [
          'A checker cannot see an employer’s private knockout questions, recruiter notes, ranking rules, candidate pool, or final decision process. It also cannot safely invent a credential, skill, metric, or responsibility merely because a job posting mentions it.',
          'Treat each finding as a prompt for review. Clarify wording when your source facts support it. If the evidence is genuinely missing, decide whether to build that skill or pursue a different role rather than adding a false claim.',
        ],
      },
      {
        heading: 'How to use a checker well',
        paragraphs: [
          'Start with a clean source resume and, when possible, the exact job description. Review the findings one by one, keep changes factual, and compare the final document with the source before applying. A checker is most useful when it helps you make deliberate edits—not when it produces an unexplained number.',
          'You can run a private review in the ATS Resume Checker, then compare ATS-friendly layouts if structure is the main issue.',
        ],
      },
    ],
    faq: [
      { q: 'Is an ATS resume checker the same as an employer ATS?', a: 'No. A checker is an independent preparation tool. It cannot reproduce every vendor, employer configuration, recruiter workflow, or hiring decision.' },
      { q: 'Can a checker guarantee that my resume passes?', a: 'No. It can identify practical risks and alignment gaps, but it cannot guarantee parsing, ranking, an interview, or a hiring result.' },
      { q: 'Should I change every keyword a checker suggests?', a: 'Only use terminology that truthfully describes your experience. Do not add skills, credentials, metrics, or responsibilities that your source facts do not support.' },
      { q: 'Do I need a job description?', a: 'Not for a general structure review. A target description makes the review more specific because it provides role requirements and terminology to compare against your resume.' },
    ],
    relatedSlugs: ['how-to-check-if-resume-is-ats-friendly', 'ats-resume-score', 'common-ats-resume-mistakes'],
  },
  {
    slug: 'how-to-check-if-resume-is-ats-friendly',
    title: 'How to Check If Your Resume Is ATS Friendly',
    description: 'Use a practical checklist to review resume text, headings, layout, evidence, keywords, and file format before submitting an application.',
    eyebrow: 'Practical checklist',
    h1: 'How to Check If Your Resume Is ATS Friendly',
    intro: 'You cannot prove that one resume will work identically in every applicant tracking system, but you can check the document for common readability, structure, and alignment risks before you apply.',
    shortAnswer: 'Check that the resume uses selectable text, a simple reading order, familiar section headings, truthful job-relevant wording, and a supported file type. Then inspect the parsed content and review every suggested edit against your source facts.',
    sections: [
      {
        heading: '1. Confirm that the important text is readable',
        paragraphs: [
          'Open the file and try to select the name, headings, dates, job titles, and bullet points. If essential information exists only inside an image, graphic, icon, or scanned page, automated parsing may miss it. A human reader may also struggle when text is too small or low contrast.',
          'Copy the text into a plain-text editor as a rough diagnostic. The order will not perfectly reproduce an employer parser, but it can reveal missing text, unexpected line breaks, or a sequence that no longer makes sense without the visual layout.',
        ],
      },
      {
        heading: '2. Review structure and section labels',
        paragraphs: ['Use a predictable reading order and familiar labels. Creative headings can be attractive, but Experience, Education, Skills, Projects, and Certifications are easier to interpret than labels that require guesswork.'],
        bullets: [
          'Place contact information in normal page text rather than relying only on headers or graphics',
          'Keep dates and employers close to the roles they describe',
          'Use consistent heading levels and bullet styles',
          'Avoid essential information split across unrelated columns or floating text boxes',
        ],
      },
      {
        heading: '3. Compare the resume with the target role',
        paragraphs: [
          'Read the job description for recurring skills, tools, responsibilities, and outcomes. Match those requirements to evidence already present in your work, education, projects, or other relevant experience. Use the employer’s terminology only when it accurately describes what you did.',
          'A missing phrase and missing evidence are different problems. You can clarify a supported concept with closer wording. You should not create a new claim when the experience is absent.',
        ],
      },
      {
        heading: '4. Run a bounded scan and perform a final human review',
        paragraphs: [
          'A private ATS resume scan can organize findings around readability, evidence, and job-description alignment. Review the result rather than chasing a generic score. After editing, verify names, dates, links, metrics, and formatting in the final exported file.',
          'Save a clean master copy and a role-specific application copy. This keeps your source history intact while allowing truthful tailoring for each application.',
        ],
      },
    ],
    faq: [
      { q: 'What makes a resume ATS friendly?', a: 'Readable text, familiar sections, a clear reading order, truthful role-relevant terminology, and a file that preserves the content all reduce avoidable parsing risk.' },
      { q: 'Can I test an ATS-friendly resume for free?', a: 'You can use the site’s anonymous basic ATS scan for one bounded review. It does not provide an official employer score or guarantee an outcome.' },
      { q: 'Are columns always rejected by ATS?', a: 'No. Parsing varies. Simple one-column layouts are easier to reason about, while complex columns, floating elements, and unclear reading order create more uncertainty.' },
      { q: 'Should I submit the same resume to every job?', a: 'Keep a factual master resume, then tailor emphasis and terminology to the target role when your real experience supports the change.' },
    ],
    relatedSlugs: ['what-is-an-ats-resume-checker', 'common-ats-resume-mistakes', 'best-resume-format-for-ats'],
  },
  {
    slug: 'ats-resume-checker-with-job-description',
    title: 'ATS Resume Checker With a Job Description',
    description: 'Learn how a job description changes an ATS resume review and how to compare requirements without copying keywords or inventing experience.',
    eyebrow: 'Role-specific review',
    h1: 'ATS Resume Checker With a Job Description',
    intro: 'Adding a target job description turns a general resume review into a more focused comparison. It helps separate supported requirements, wording gaps, evidence gaps, and claims that need human review.',
    shortAnswer: 'Use the exact job description to compare its responsibilities, skills, tools, and qualifications with truthful evidence in your resume. The goal is alignment and clarity—not copying every phrase or manufacturing a match.',
    sections: [
      {
        heading: 'What changes when you include a job description',
        paragraphs: [
          'A general scan can inspect file readability and document structure. A job-description review adds a target: the role’s stated responsibilities, required qualifications, preferred skills, and vocabulary. That makes the findings more useful for a specific application.',
          'The comparison still cannot reveal hidden employer criteria or predict the candidate pool. It can only work with the resume and posting you provide, so the quality and completeness of those sources matter.',
        ],
      },
      {
        heading: 'Separate four kinds of findings',
        paragraphs: ['A useful comparison should not flatten every difference into a missing-keyword warning. Review the relationship between each requirement and your source evidence.'],
        bullets: [
          'Supported: the resume already contains clear, relevant evidence',
          'Missing wording: the evidence exists but uses terminology that may be too broad or indirect',
          'Missing evidence: the source does not support the requirement',
          'Ambiguous: the wording could be interpreted more than one way and needs human judgment',
        ],
      },
      {
        heading: 'How to tailor without keyword stuffing',
        paragraphs: [
          'Prioritize important responsibilities and repeated requirements, then connect them to concrete examples. A skill list alone is weaker than a truthful bullet showing how the skill was used, in what context, and with what outcome.',
          'Do not paste entire sentences from the posting. Use natural language, preserve your voice, and keep each claim defensible in an interview. If a requirement is absent, leave it absent or address the gap through learning and experience.',
        ],
      },
      {
        heading: 'A focused review workflow',
        paragraphs: [
          'Remove unrelated boilerplate from the job description, but keep the role title, responsibilities, qualifications, and relevant company context. Upload the current resume, run the comparison, inspect the evidence behind every finding, and save changes as a new version rather than overwriting your source.',
          'Finish by reading the resume as a recruiter would. It should communicate fit clearly without sounding like a copy of the posting.',
        ],
      },
    ],
    faq: [
      { q: 'Should I paste the full job description into the checker?', a: 'Include the responsibilities and qualifications that define the role. You can omit unrelated navigation, equal-opportunity boilerplate, and repeated page furniture.' },
      { q: 'Does matching more keywords guarantee a higher ranking?', a: 'No. Systems and workflows differ, and hiring decisions involve more than keyword overlap. Relevance, evidence, clarity, and human review still matter.' },
      { q: 'What if the job description requests a skill I do not have?', a: 'Do not add it as a claim. Decide whether another experience provides truthful transferable evidence, whether you can build the skill, or whether the role is not the right target yet.' },
      { q: 'Can I review a resume without a job description?', a: 'Yes. A general scan can still inspect readability, structure, and evidence quality, but it cannot evaluate alignment with one specific role.' },
    ],
    relatedSlugs: ['ats-resume-keywords', 'how-to-check-if-resume-is-ats-friendly', 'ats-resume-score'],
  },
  {
    slug: 'ats-resume-score',
    title: 'ATS Resume Score: What It Means—and What It Does Not',
    description: 'Understand why ATS resume scores differ, what a transparent diagnostic can measure, and why no universal score guarantees an interview.',
    eyebrow: 'Score interpretation',
    h1: 'ATS Resume Score: What It Means and What It Doesn’t',
    intro: 'An ATS resume score is usually a tool-specific summary, not an official number shared by employers. Its value depends on the inputs, method, categories, and evidence behind it.',
    shortAnswer: 'There is no universal ATS score or pass mark. Treat any number as a diagnostic from one tool, inspect the underlying findings, and make only truthful changes that improve clarity or role alignment.',
    sections: [
      {
        heading: 'Why two checkers can produce different scores',
        paragraphs: [
          'Resume tools choose their own categories, weights, keyword rules, and formatting checks. One may emphasize phrase overlap, another document structure, and another completeness. Different job descriptions also produce different comparisons.',
          'Employer systems are not a single standardized exam. They use different vendors, versions, integrations, configurations, and recruiter workflows. A consumer checker generally cannot see those private settings.',
        ],
      },
      {
        heading: 'What a score may summarize',
        paragraphs: ['When a tool explains its method, a score may provide a compact view of several observable checks. The number is useful only when you can inspect what contributed to it.'],
        bullets: [
          'Whether important text appears readable and structured',
          'Whether expected sections are present',
          'Whether a target description and resume share supported terminology',
          'Whether claims are specific enough to evaluate',
          'Whether the file or layout creates review risks',
        ],
      },
      {
        heading: 'What a score does not prove',
        paragraphs: [
          'A high tool score does not prove that an employer will parse the file the same way, rank the application highly, invite you to interview, or hire you. A low score does not prove automatic rejection either. Recruiter judgment, knockout questions, work authorization, location, timing, competition, and many other factors may affect the process.',
          'Be cautious with claims about a fixed pass percentage. Without access to the employer’s actual workflow and decision data, that threshold is not verifiable.',
        ],
      },
      {
        heading: 'Use findings instead of chasing a number',
        paragraphs: [
          'Start with issues you can verify: unreadable text, unclear headings, unsupported claims, missing role evidence, or terminology that does not accurately reflect your background. Make one deliberate revision at a time and keep the source evidence intact.',
          'A transparent checker should help you understand why a finding exists. That explanation is more actionable than raising an unexplained score by repeating keywords.',
        ],
      },
    ],
    faq: [
      { q: 'What is a good ATS resume score?', a: 'There is no universal good score. Each tool defines its own method, and employers do not share one standard pass mark.' },
      { q: 'Do employers see the score from an online checker?', a: 'Generally no. The checker’s score belongs to that tool. An employer may use a different system and process.' },
      { q: 'Can keyword repetition raise a score?', a: 'It may affect some tool-specific calculations, but keyword stuffing reduces clarity and does not create missing experience. Use accurate terminology in context.' },
      { q: 'What should I improve first?', a: 'Prioritize readable text, clear sections, factual evidence, and alignment with the main responsibilities of the target role.' },
    ],
    relatedSlugs: ['what-is-an-ats-resume-checker', 'ats-resume-checker-with-job-description', 'ats-resume-keywords'],
  },
  {
    slug: 'ats-resume-keywords',
    title: 'ATS Resume Keywords: Match a Job Description Truthfully',
    description: 'Find role-relevant ATS resume keywords, connect them to real evidence, and tailor your resume without copying or keyword stuffing.',
    eyebrow: 'Truthful alignment',
    h1: 'ATS Resume Keywords: How to Match a Job Description',
    intro: 'ATS resume keywords are role-relevant terms for skills, tools, responsibilities, qualifications, and outcomes. They help when they describe your real background in clear context—not when they are copied into a list without evidence.',
    shortAnswer: 'Identify recurring requirements in the job description, map each important term to evidence in your background, and use the employer’s language only where it is accurate. Missing evidence should remain a gap, not become a fabricated keyword claim.',
    sections: [
      {
        heading: 'Find the terms that define the role',
        paragraphs: [
          'Start with the responsibilities and required qualifications rather than every word in the posting. Look for repeated capabilities, named tools, methods, certifications, domains, and outcome language. The role title and seniority can also indicate which terms deserve emphasis.',
          'Separate core requirements from generic company language. Words such as collaborative or fast-paced may describe culture, while terms such as financial modeling, React, patient intake, or account reconciliation identify concrete work.',
        ],
      },
      {
        heading: 'Build an evidence map before editing',
        paragraphs: ['For each important requirement, locate a source fact in your experience, projects, education, certifications, or other relevant work. Classify the relationship before changing the resume.'],
        bullets: [
          'Direct evidence: you performed the same or closely related work',
          'Transferable evidence: a different context demonstrates the underlying capability',
          'Wording gap: the evidence is present but described too generally',
          'Evidence gap: nothing in the source supports the requirement',
        ],
      },
      {
        heading: 'Put keywords where they explain real work',
        paragraphs: [
          'Use important terms in a summary, skills section, or work bullet only when the surrounding content supports them. A work bullet can connect the skill to an action and result. A skills list may help scanning, but it should not make claims that the experience section contradicts.',
          'Use common abbreviations and full names when both are relevant and truthful, such as Search Engine Optimization (SEO), but avoid unnatural repetition. Write for a recruiter first.',
        ],
      },
      {
        heading: 'Avoid common keyword mistakes',
        paragraphs: [
          'Do not hide text, paste the full posting, repeat a phrase in every bullet, or add a credential you do not hold. Do not assume synonyms are always equivalent; a related tool or method may require different experience.',
          'After tailoring, read every changed sentence aloud and confirm that you could defend it in an interview. Then use a job-description comparison to identify wording and evidence gaps you may have missed.',
        ],
      },
    ],
    faq: [
      { q: 'How many ATS keywords should a resume include?', a: 'There is no fixed count. Cover the important role requirements that your background genuinely supports, using natural language and enough context to show evidence.' },
      { q: 'Should I copy exact phrases from the job description?', a: 'Use exact terminology when it is the normal name for a skill, tool, or responsibility you actually have. Do not copy full sentences or claims that are not yours.' },
      { q: 'Where should ATS keywords go?', a: 'Place them where they accurately describe your summary, skills, projects, or work evidence. Context is more useful than an isolated list.' },
      { q: 'What if I use a synonym instead of the posting’s term?', a: 'Clarify the terminology when both terms describe the same real experience. Do not treat related but different skills as interchangeable.' },
    ],
    relatedSlugs: ['ats-resume-checker-with-job-description', 'common-ats-resume-mistakes', 'how-to-check-if-resume-is-ats-friendly'],
  },
  {
    slug: 'best-resume-format-for-ats',
    title: 'Best Resume Format for ATS: Clear, Simple, and Factual',
    description: 'Choose an ATS-friendly resume format with readable text, familiar sections, a clear order, and a layout that supports human review.',
    eyebrow: 'Layout guidance',
    h1: 'Best Resume Format for ATS',
    intro: 'The safest general choice is a clear resume with selectable text, familiar headings, consistent dates, and a simple reading order. No layout is guaranteed across every system, so favor clarity over decoration.',
    shortAnswer: 'Use a simple one-column format when you want the easiest reading order to verify. Keep essential information in normal text, use familiar sections, and test the final PDF or DOCX before applying.',
    sections: [
      {
        heading: 'Start with a predictable reading order',
        paragraphs: [
          'A recruiter and a parser should be able to move from your name and contact details to summary, experience, education, and skills without guessing which block comes next. One-column layouts make that order easier to inspect, especially when the resume contains dense work history.',
          'A carefully built multi-column document may work in some systems, but sidebars, floating boxes, and overlapping elements create more variables. If a second column holds essential qualifications, test the extracted text order before submitting.',
        ],
      },
      {
        heading: 'Use familiar sections and consistent details',
        paragraphs: ['Choose headings that communicate their purpose immediately. Keep company names, job titles, locations, and dates together, and use one date style throughout the document.'],
        bullets: [
          'Professional Summary or Profile when it adds role-specific context',
          'Experience with jobs in a clear reverse-chronological sequence',
          'Education, Certifications, Skills, and Projects when relevant',
          'Standard bullet characters and readable font sizes',
          'Visible URLs instead of important links hidden behind icons alone',
        ],
      },
      {
        heading: 'Reverse chronological, functional, or hybrid?',
        paragraphs: [
          'Reverse-chronological resumes are easy to follow when recent experience supports the target role. A hybrid format can lead with a concise skills summary while preserving a complete work timeline. Purely functional formats may hide chronology and make it harder for a recruiter to connect skills to employers and dates.',
          'Career changers do not need to erase their history. Reframe relevant transferable evidence, add selected projects or training, and keep the timeline understandable.',
        ],
      },
      {
        heading: 'Check the exported file, not only the editor',
        paragraphs: [
          'Export the resume, reopen it, select and copy the text, test links, and inspect page breaks. Confirm that bullets, dates, and section headings remain attached to the right content. The file that looks correct in an editor may change during export.',
          'Compare ATS-friendly resume templates for a practical starting point, then run a private scan to review the final structure and evidence.',
        ],
      },
    ],
    faq: [
      { q: 'Is a one-column resume always required for ATS?', a: 'No, but it provides a simple reading order that is easier to verify. Complex columns and floating elements create more parsing uncertainty.' },
      { q: 'Which resume format works for career changers?', a: 'A hybrid format can highlight transferable skills while preserving clear dates and employers. Keep every claim connected to truthful evidence.' },
      { q: 'Can I use color on an ATS-friendly resume?', a: 'Limited color can be readable, but do not use color alone to communicate essential information. Maintain strong contrast and clear text.' },
      { q: 'Should contact information go in the header?', a: 'Keep essential contact details in ordinary readable text. Some document headers may be treated differently by different parsers.' },
    ],
    relatedSlugs: ['pdf-vs-docx-for-ats', 'common-ats-resume-mistakes', 'how-to-check-if-resume-is-ats-friendly'],
  },
  {
    slug: 'common-ats-resume-mistakes',
    title: 'Common ATS Resume Mistakes—and How to Fix Them',
    description: 'Review common ATS resume mistakes involving images, columns, headings, keywords, evidence, dates, and file exports.',
    eyebrow: 'Avoidable risks',
    h1: 'Common ATS Resume Mistakes',
    intro: 'Most ATS-related resume problems are not secret tricks. They are practical issues: unreadable text, unclear structure, unsupported keywords, inconsistent details, or a file that changes during export.',
    shortAnswer: 'Avoid image-only text, unclear headings, complex reading order, keyword stuffing, unsupported claims, inconsistent dates, and untested exports. Fix the source document, then review the final file.',
    sections: [
      {
        heading: 'Mistake 1: Essential information is not normal text',
        paragraphs: [
          'Names, contact details, skills, or accomplishments placed only inside images, charts, icons, or scanned pages may not be available as text. Decorative graphics can support a design, but they should not carry information that disappears when the visual layer is removed.',
          'Select and copy the important content from the final file. If it is missing or arrives in an unusable order, simplify the source layout and export again.',
        ],
      },
      {
        heading: 'Mistake 2: The structure requires guesswork',
        paragraphs: ['Unusual section labels, disconnected dates, sidebars, nested tables, and floating text boxes can make the reading sequence unclear. A recruiter should not need to decode where one role ends and another begins.'],
        bullets: [
          'Use familiar headings and consistent hierarchy',
          'Keep titles, employers, and dates in one logical block',
          'Avoid splitting one accomplishment across columns or pages',
          'Use standard bullets instead of icons as the only markers',
        ],
      },
      {
        heading: 'Mistake 3: Keywords are copied without evidence',
        paragraphs: [
          'Repeating the job title or pasting a list of requirements does not create qualification. Keywords should identify real tools, methods, responsibilities, and outcomes. Connect the terms to concrete experience that you can explain.',
          'Hidden text, white-on-white phrases, and excessive repetition are poor practices. They reduce trust and may make the resume harder for humans to read.',
        ],
      },
      {
        heading: 'Mistake 4: The final file is never tested',
        paragraphs: [
          'Page breaks, fonts, links, bullets, and spacing may change between the editor and exported PDF or DOCX. Reopen the exact application file, verify its text and links, and check that no important line is cut off or moved to the wrong section.',
          'A final ATS resume check can help organize these risks, but the human review remains essential. Confirm every fact, date, metric, and role-specific edit before submission.',
        ],
      },
    ],
    faq: [
      { q: 'Do tables always break an ATS resume?', a: 'Not always. Results vary, but complex tables and nested layouts create more uncertainty than a straightforward reading order.' },
      { q: 'Are icons safe on a resume?', a: 'Icons can be decorative, but do not rely on them alone for contact details, skill levels, or other essential information.' },
      { q: 'Is keyword stuffing an ATS strategy?', a: 'No. Use accurate role terminology in context. Repetition cannot replace missing evidence and makes the document less useful to a recruiter.' },
      { q: 'Why should I test the exported file?', a: 'Export can alter fonts, page breaks, text order, links, and spacing. The final application file—not the editor view—is what the employer receives.' },
    ],
    relatedSlugs: ['how-to-check-if-resume-is-ats-friendly', 'ats-resume-keywords', 'best-resume-format-for-ats'],
  },
  {
    slug: 'pdf-vs-docx-for-ats',
    title: 'PDF vs DOCX for ATS: Which Resume Format to Use?',
    description: 'Compare PDF and DOCX resumes for ATS submissions, understand the trade-offs, and choose the file type requested by the employer.',
    eyebrow: 'File choice',
    h1: 'PDF vs DOCX for ATS: Which Resume Format Should You Use?',
    intro: 'Both PDF and DOCX resumes may be accepted by modern application systems. The employer’s instructions come first; when either is allowed, choose the file that preserves readable text and a clear structure after export.',
    shortAnswer: 'Submit the format requested in the application. If both PDF and DOCX are accepted, test the exact file: confirm selectable text, correct reading order, working links, intact page breaks, and no missing symbols or sections.',
    sections: [
      {
        heading: 'When PDF is useful',
        paragraphs: [
          'PDF usually preserves the visual appearance of a resume across devices. That consistency helps when spacing, page breaks, and typography matter. A text-based PDF can remain searchable and selectable while keeping the intended layout.',
          'A PDF created from a scan or image is different. If the content is not available as text, parsing becomes less reliable. Export from the source document rather than printing and scanning the page.',
        ],
      },
      {
        heading: 'When DOCX is useful',
        paragraphs: [
          'DOCX stores editable document structure and is explicitly requested by some employers, recruiters, or application portals. It can provide accessible text when the document uses straightforward styles and common fonts.',
          'The appearance may shift if a device substitutes fonts or interprets spacing differently. Avoid complex floating elements and reopen the saved file to confirm that the content remains in the expected order.',
        ],
      },
      {
        heading: 'Use the employer’s instructions as the decision rule',
        paragraphs: ['If the posting or upload field names a format, follow it. Do not convert a requested DOCX to PDF merely because one general article prefers PDF, or vice versa. The actual application requirement is more relevant than a universal rule.'],
        bullets: [
          'Confirm the accepted extension and file-size limit',
          'Use a descriptive filename without sensitive extra details',
          'Check that text is selectable and links work',
          'Verify headings, dates, bullets, and page breaks',
          'Keep a source copy so you can export another format when needed',
        ],
      },
      {
        heading: 'Test both formats when the choice is open',
        paragraphs: [
          'Export a PDF and save a DOCX from the same source. Compare the extracted text order, visual layout, links, and page count. Choose the version with fewer issues, then upload that exact file to a private resume checker if you want a structured review.',
          'File format cannot compensate for unsupported claims or poor role alignment. After the technical check, compare the content with the target job description and keep every edit factual.',
        ],
      },
    ],
    faq: [
      { q: 'Is PDF or DOCX better for ATS?', a: 'Neither is universally better. Follow the employer’s requested format. When both are accepted, use the version that preserves readable text and structure in your final test.' },
      { q: 'Can an ATS read a PDF resume?', a: 'Many systems can read text-based PDFs, but vendors and configurations vary. Image-only or unusually structured PDFs create more risk.' },
      { q: 'Can formatting change in a DOCX resume?', a: 'Yes. Fonts, spacing, page breaks, and floating elements may shift across software. Reopen and inspect the exact saved file.' },
      { q: 'Should I keep both file types?', a: 'Yes. Keep a clean source document and tested PDF and DOCX exports so you can follow each application’s instructions.' },
    ],
    relatedSlugs: ['best-resume-format-for-ats', 'common-ats-resume-mistakes', 'how-to-check-if-resume-is-ats-friendly'],
  },
] as const satisfies readonly AtsResource[];

export type AtsResourceSlug = (typeof atsResources)[number]['slug'];

export function getAtsResource(slug: string): AtsResource | undefined {
  return atsResources.find((resource) => resource.slug === slug);
}

export const atsResourcePaths = atsResources.map((resource) => `/resources/ats-resumes/${resource.slug}`);
