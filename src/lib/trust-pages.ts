export type TrustPage = {
  title: string;
  description: string;
  eyebrow: string;
  intro: string;
  updated: string;
  sections: Array<{ heading: string; paragraphs: string[]; bullets?: string[] }>;
};

export const trustPages: Record<'about' | 'methodology' | 'editorial-policy', TrustPage> = {
  about: {
    title: 'About AI Career Test',
    description: 'What AI Career Test offers, who it supports, and the limits of its career-exploration tools.',
    eyebrow: 'About the service',
    intro: 'AI Career Test is a self-exploration platform for adults comparing career directions and preparing practical job-search materials.',
    updated: 'Last updated August 11, 2026',
    sections: [
      {
        heading: 'Who the service is for',
        paragraphs: ['The tools are designed for job seekers, people considering a career change, and early-career users who want a structured way to compare interests, work preferences, strengths, and next steps.'],
      },
      {
        heading: 'What the platform covers',
        paragraphs: ['The public experience includes a free career test, reviewed career guides, ATS resume-review resources, interview-preparation guides, and examples that help users understand the available paid and private tools before deciding whether to use them.'],
        bullets: ['Career self-exploration and explainable direction matching', 'Private resume readability and evidence review', 'Interview-question intent, response structure, and practice prompts'],
      },
      {
        heading: 'What the platform does not provide',
        paragraphs: ['AI Career Test does not provide professional career counseling, recruiting, legal, immigration, financial, medical, or mental-health advice. It does not provide a psychological diagnosis and does not guarantee employment, interviews, compensation, admission, visa, ATS, or other outcomes.'],
      },
      {
        heading: 'Operator and contact',
        paragraphs: ['AI Career Test is operated by an individual operator. Product and support questions can be sent to support@aicareertest.work. Do not send passwords, payment-card details, private assessment answers, resume text, or other sensitive information by email.'],
      },
    ],
  },
  methodology: {
    title: 'Career Test Methodology',
    description: 'How AI Career Test organizes self-reported interests, work style, values, skills, and career-direction signals—and where its limits apply.',
    eyebrow: 'Transparent methodology',
    intro: 'The assessment is a structured self-exploration tool. It organizes self-reported preferences into explainable signals and possible directions to investigate; it is not a clinical, diagnostic, or employment-selection instrument.',
    updated: 'Algorithm career-fit-v2.0.0 · Question bank 3.0.0 · O*NET® 31.1 Database',
    sections: [
      {
        heading: 'What the assessment considers',
        paragraphs: ['The 40 statements include 18 about activities, five about work style, six about values, five about self-reported skills and six about AI use. Each answer uses a five-point scale and contributes to one indicator.'],
        bullets: ['RIASEC-style interest signals: Realistic, Investigative, Artistic, Social, Enterprising, and Conventional', 'Big Five–informed work-style signals', 'Work values such as stability, autonomy, impact, compensation, growth, and creativity', 'Practical skill preferences and AI-era work preferences such as learning, output judgment, privacy, planning, and experimentation'],
      },
      {
        heading: 'How scores and matches are produced',
        paragraphs: ['We compare your answers with 878 US occupational profiles. Activity interests count for 65%, work style for 20% and self-rated skills for 15%. Values and AI responses guide follow-up questions and suggested activities. Pay, schedule and actual AI use vary between employers. Earlier results keep their original scoring rules.', 'We average three answers per interest area and compare the level and pattern across six areas. For style and skills we compare five self-reports in each group with the relative importance or impact of related occupational attributes. For example, interest in new ideas is compared with innovation. These are approximate comparisons. A high number indicates closer alignment on our scale, never a probability of success.', 'We show up to two occupations per SOC minor group. A spread below 25 points across interest areas, or all six areas below 50, triggers five unranked examples instead of a fit score. These are product rules. The results have not been validated as predictors of career outcomes.'],
      },
      {
        heading: 'How AI is used',
        paragraphs: ['Defined report-generation and Career Coach workflows may use the official DeepSeek API with restricted aggregate scores, strongest signals, career-match identifiers, and locally mapped intent or stage codes. Raw 40-question answers and account, session, order, or contact identifiers are excluded from that model route. The current boundaries are described in the AI Policy and Privacy Policy.'],
      },
      {
        heading: 'Limits and appropriate use',
        paragraphs: ['The assessment does not know a user’s full work history, qualifications, location, labor market, health, finances, family responsibilities, access needs, or other personal constraints. Self-report answers can change with context and time. The output supports self-exploration; it does not provide a psychological diagnosis, professional career counseling, hiring assessment, or a guarantee that a direction will fit or produce a job outcome.'],
      },
      {
        heading: 'How to use a result',
        paragraphs: ['Treat each match as a hypothesis. Compare the role’s real tasks, environment, entry requirements, trade-offs, and local opportunities. Test promising directions through informational conversations, short projects, coursework, volunteering, or carefully chosen applications before making a major decision.'],
      },
      {
        heading: 'Sources, review, and updates',
        paragraphs: ['The assessment dimensions are informed by established career-interest and personality frameworks, including RIASEC and Big Five concepts, but this product is not presented as a licensed standardized assessment or as scientifically validated for clinical, hiring, or high-stakes use. Public career guides identify their own sources and review information, including O*NET where applicable. Material changes to questions, scoring, career profiles, model processing, or limitations require version and policy review.'],
      },
    ],
  },
  'editorial-policy': {
    title: 'Editorial Policy',
    description: 'How AI Career Test selects, sources, reviews, updates, and corrects public career, resume, and interview content.',
    eyebrow: 'Content standards',
    intro: 'This policy explains the publication standards for public career guides, ATS resume resources, interview-preparation content, and product explanations.',
    updated: 'Last reviewed August 11, 2026',
    sections: [
      {
        heading: 'User task first',
        paragraphs: ['Content is organized around a specific user question or decision: understanding a career, comparing a direction, improving resume readability, or preparing evidence for an interview. Pages should provide distinct practical value rather than exist only to target a keyword.'],
      },
      {
        heading: 'Sources and factual claims',
        paragraphs: ['Career facts should use identifiable, relevant sources such as O*NET, the U.S. Bureau of Labor Statistics, or another primary or official source where appropriate. Product, pricing, privacy, retention, and AI-processing statements must match the current implemented service and approved policies. Sources do not imply endorsement.'],
      },
      {
        heading: 'AI-assisted content',
        paragraphs: ['AI tools may assist with drafting, organization, or language review. AI assistance is not treated as evidence. Factual claims still require source or product-contract support, examples must not be presented as a real person’s experience, and content must not invent credentials, outcomes, experts, authors, or endorsements.'],
      },
      {
        heading: 'Review and publication',
        paragraphs: ['Public catalog entries are released only when required source and review states are available. General guidance and product pages are checked against the current product scope, policy boundaries, and user task before publication. Publication does not turn informational content into professional advice.'],
      },
      {
        heading: 'Updates and corrections',
        paragraphs: ['Pages may be updated when a source changes, the product changes, a limitation becomes clearer, or an error is reported. Material edits should update the visible review date where the page provides one. Corrections can be reported to support@aicareertest.work with the page URL and supporting source; do not include sensitive personal information.'],
      },
      {
        heading: 'Commercial independence',
        paragraphs: ['Public guidance is not written to promise a purchase outcome. If sponsored, affiliate, or paid editorial relationships are introduced in the future, they must be clearly disclosed before publication. No such relationship should be inferred where none is stated.'],
      },
    ],
  },
};
