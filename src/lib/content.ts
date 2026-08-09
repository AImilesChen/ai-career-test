export const siteUrl = 'https://aicareertest.work';

export const faq = [
  { q: 'Is this a personality test?', a: 'It includes personality elements, but also considers interests, values, skills, and AI readiness. The goal is to suggest directions, not label you.' },
  { q: 'Is the career test accurate?', a: 'It uses established career psychology frameworks and structured interpretation. It is a self-exploration tool, not a professional assessment. Use results as a starting point.' },
  { q: 'How much does the full report cost?', a: 'The Full Career Report is a one-time purchase of $9.99 tax included. The Resume Direction Pack is a separate one-time purchase of $19.99 tax included.' },
  { q: 'What do I get for free?', a: 'You can answer all 40 questions and see your top career matches with a basic summary. Additional report formats are separate one-time options.' },
];

type SeoSection = { heading: string; body: string };
type SeoFaq = { q: string; a: string };
type SeoPage = {
  title: string;
  description: string;
  h1: string;
  headline: string;
  sub: string;
  sections: SeoSection[];
  example: string;
  nextSteps: string[];
  faq: SeoFaq[];
};

export const seoPages: Record<string, SeoPage> = {
  '/career-test': {
    title: 'Career Test with AI Insights — Explore Directions',
    description: 'Explore career matches through RIASEC interests, Big Five traits, work values, strengths, and practical next steps.',
    h1: 'Career Test with Explainable AI Insights',
    headline: 'Explore careers that fit your work patterns',
    sub: 'Organize interests, personality signals, values, strengths, and AI-era preferences into directions you can investigate—not a label or guaranteed outcome.',
    sections: [
      { heading: 'Several signals, one clearer view', body: 'Career direction is rarely explained by personality alone. The assessment considers the activities that hold your attention, the environments where you prefer to work, the values that guide decisions, and the strengths you use to move work forward.' },
      { heading: 'Understand why a match appears', body: 'A useful match should connect back to your answer patterns. Review the interests, values, work-style signals, and strengths behind a direction, then lower it if the explanation does not fit your experience.' },
      { heading: 'Test the direction in real life', body: 'Compare daily work, learning requirements, entry paths, and trade-offs. Use conversations, small projects, courses, or targeted applications to collect evidence before making a major decision.' },
    ],
    example: 'If analytical problem-solving and structured work both appear strongly, data-oriented roles may surface. Treat that as a prompt to compare real tasks and requirements, not proof that one role is right for you.',
    nextSteps: ['Take the free 40-question assessment', 'Review the reasons behind two starter matches', 'Compare their daily work and entry paths in the career library'],
    faq: [
      { q: 'What does the career test consider?', a: 'It combines RIASEC interests, Big Five personality signals, work values, practical strengths, and AI-era preferences.' },
      { q: 'Will it identify one perfect job?', a: 'No. Matches are research hypotheses, not professional advice, predictions, or guarantees.' },
    ],
  },
  '/ai-career-change-test': {
    title: 'AI Career Change Test — Map Transferable Skills',
    description: 'Thinking about changing careers? Compare transferable strengths, adjacent directions, and evidence gaps before investing in a move.',
    h1: 'AI Career Change Test',
    headline: 'Map what can transfer before starting over',
    sub: 'Use your current work patterns and evidence to compare adjacent directions, identify genuine gaps, and form better questions before investing in training.',
    sections: [
      { heading: 'Inventory evidence you already have', body: 'List projects, decisions, outcomes, collaboration patterns, and tools you have actually used. A direction becomes more practical when its daily work connects to evidence you can already explain.' },
      { heading: 'Compare an adjacent move', body: 'An adjacent role may reuse more of your experience than a complete reset. Compare which responsibilities transfer, which claims still need proof, and which gaps genuinely require training.' },
      { heading: 'Validate before you invest', body: 'Read current job descriptions, talk with practitioners, and complete one bounded project before paying for a long course or leaving stable work. Update your direction when the evidence changes.' },
    ],
    example: 'A project coordinator exploring operations analysis may reuse stakeholder, planning, and process evidence while testing the analytical gap through a small reporting project.',
    nextSteps: ['Write down three recurring strengths from real work', 'Compare one adjacent role with one larger change', 'Validate the main skill gap with current job descriptions'],
    faq: [
      { q: 'Can the test tell me whether to quit my job?', a: 'No. It can organize exploration signals, but financial, health, family, and labor-market decisions require your own judgment and, when useful, qualified advice.' },
      { q: 'Does a career change mean starting from zero?', a: 'Not necessarily. Transferable evidence may support an adjacent move, but role-specific gaps still need honest validation.' },
    ],
  },
  '/career-personality-test': {
    title: 'Career Personality Test — Add Interests & Values',
    description: 'Use personality as one career signal alongside interests, values, strengths, and preferred work conditions.',
    h1: 'Career Personality Test with More Context',
    headline: 'Personality is one signal, not your destiny',
    sub: 'See how work style interacts with interests, values, strengths, and practical preferences instead of reducing career fit to a personality label.',
    sections: [
      { heading: 'Use personality as context', body: 'Work-style preferences can help explain how you approach structure, collaboration, uncertainty, and pace. They do not determine what you can learn or which occupation you must choose.' },
      { heading: 'Compare the environment, not just the title', body: 'The same occupation can feel different across teams and organizations. Investigate autonomy, meeting load, feedback, pace, and decision ownership alongside the job title.' },
      { heading: 'Notice where context changes you', body: 'Preferences can shift with experience, safety, management quality, health, and life stage. If a result conflicts with repeated real-world evidence, treat the result as the weaker signal.' },
    ],
    example: 'Two people with similar creative interests may prefer different roles because one values solitary depth while the other gains energy from frequent collaboration.',
    nextSteps: ['Review the work-style signals behind a match', 'Compare two environments within the same occupation', 'Check the result against repeated real experience'],
    faq: [
      { q: 'Does personality determine career fit?', a: 'No. Personality is one signal among several, and preferences can change with context and experience.' },
      { q: 'Can personality show what I am capable of?', a: 'No. A preference score is not a measure of credentials, learning ability, or job performance.' },
    ],
  },
  '/career-test-for-adults': {
    title: 'Career Test for Adults — Explore Your Next Move',
    description: 'Explore a next career move using current values, transferable evidence, work preferences, and practical constraints.',
    h1: 'Career Test for Adults',
    headline: 'Bring your experience into the next decision',
    sub: 'Use the assessment to organize what has changed, what still fits, and which directions deserve low-risk investigation.',
    sections: [
      { heading: 'Start with what has changed', body: 'A direction that suited you earlier may no longer fit your values, energy, responsibilities, or preferred way of working. Name those changes before comparing new roles.' },
      { heading: 'Keep experience visible', body: 'Past work contains evidence about responsibilities, decisions, relationships, and outcomes. Translate that evidence instead of assuming a new direction requires erasing your history.' },
      { heading: 'Add practical constraints', body: 'Location, income needs, accessibility, education time, family responsibilities, and hiring conditions affect whether a direction is workable. The assessment cannot know these unless you add them to the decision.' },
    ],
    example: 'An experienced manager seeking less people leadership might compare specialist roles that still use planning and domain knowledge without assuming all previous experience is irrelevant.',
    nextSteps: ['Name the work conditions you want to keep or change', 'Compare two roles that reuse existing evidence differently', 'Choose a reversible experiment before committing'],
    faq: [
      { q: 'Is this only for people changing industries?', a: 'No. It can support exploration within an occupation, an adjacent move, a return to work, or a broader change.' },
      { q: 'Does age reduce the value of the result?', a: 'No, but the result must be interpreted alongside your experience, responsibilities, constraints, and local opportunities.' },
    ],
  },
  '/career-test-after-30': {
    title: 'Career Test After 30 — Plan a Practical Move',
    description: 'Explore career directions after 30 without ignoring experience, financial needs, learning time, or other real constraints.',
    h1: 'Career Test After 30',
    headline: 'Explore change without pretending to start from scratch',
    sub: 'Compare directions through current values, transferable evidence, realistic gaps, and bounded experiments.',
    sections: [
      { heading: 'Treat experience as evidence', body: 'Your history can reveal durable strengths, preferred responsibilities, and conditions that drain or support you. Use specific examples rather than relying only on a new test score.' },
      { heading: 'Price the transition honestly', body: 'Estimate learning time, temporary income changes, location limits, and credential requirements. A direction can be interesting without being practical right now.' },
      { heading: 'Design a smaller first move', body: 'A project, internal transfer, freelance test, volunteer role, or informational conversation can produce evidence with less risk than an immediate resignation.' },
    ],
    example: 'Someone moving from sales to customer success may already have discovery and relationship evidence while needing to validate product-workflow and retention responsibilities.',
    nextSteps: ['List the evidence you want to carry forward', 'Estimate the real transition cost of one direction', 'Run one small experiment before making an irreversible move'],
    faq: [
      { q: 'Is it too late to change careers after 30?', a: 'A test cannot answer that. Feasibility depends on your evidence, constraints, opportunities, support, and the transition you design.' },
      { q: 'Should I retrain before applying?', a: 'Validate the actual gap first. Some adjacent roles may value existing evidence more than a new credential.' },
    ],
  },
  '/career-aptitude-test': {
    title: 'Career Aptitude Test — Skills, Interests & Fit',
    description: 'Compare interests, strengths, values, and work preferences without treating a self-reported score as proof of ability.',
    h1: 'Career Aptitude Test for Self-Exploration',
    headline: 'Separate preferences from proven capability',
    sub: 'Use several career signals to generate directions, then verify skills and role requirements with real evidence.',
    sections: [
      { heading: 'What this test can measure', body: 'Structured questions can organize self-reported interests, preferences, values, and perceived strengths. They cannot certify technical competence, credentials, or job readiness.' },
      { heading: 'Add evidence to every strength', body: 'A useful strength claim points to a task, project, decision, or outcome you can explain. If evidence is missing, treat the strength as something to test rather than something already proven.' },
      { heading: 'Compare requirements directly', body: 'Read current role descriptions and distinguish learnable tools from deeper experience requirements. Avoid copying keywords or claiming qualifications you do not have.' },
    ],
    example: 'A high self-reported analytical preference may justify exploring analysis work, but a small project or work sample is better evidence of current capability.',
    nextSteps: ['Review the preferences behind each match', 'Attach a real example to each claimed strength', 'Compare your evidence with current role requirements'],
    faq: [
      { q: 'Is this a validated ability exam?', a: 'No. It is a self-exploration assessment, not a proctored aptitude, credential, or hiring test.' },
      { q: 'Will employers see my result?', a: 'The public assessment is for your exploration. Do not treat a result as an employer credential.' },
    ],
  },
  '/what-career-is-right-for-me': {
    title: 'What Career Is Right for Me? — Compare Options',
    description: 'Turn the question “What career is right for me?” into a structured comparison of work patterns, evidence, and constraints.',
    h1: 'What Career Is Right for Me?',
    headline: 'Replace one perfect answer with better comparisons',
    sub: 'Use your signals to generate plausible directions, then compare daily work, evidence, constraints, and next experiments.',
    sections: [
      { heading: 'Why there may be several good options', body: 'A combination of interests and strengths can support more than one occupation. Different roles may satisfy the same value through different tasks and environments.' },
      { heading: 'Compare the work, not the image', body: 'Job titles and public impressions can hide the daily reality. Review recurring tasks, collaboration patterns, pace, entry routes, and trade-offs before deciding a role fits.' },
      { heading: 'Make the next decision smaller', body: 'You do not need a lifelong answer before acting. Choose the next useful experiment that reduces uncertainty and produces evidence.' },
    ],
    example: 'Someone who values helping people and solving complex problems might compare education, healthcare, research, advisory, and product roles rather than forcing one immediate answer.',
    nextSteps: ['Generate a small set of plausible directions', 'Compare daily tasks and practical constraints', 'Choose one experiment that reduces the biggest uncertainty'],
    faq: [
      { q: 'Can a test tell me the one right career?', a: 'No. It can organize options and reasons to investigate, but your evidence, constraints, and experience determine what is practical.' },
      { q: 'What if none of the matches feel right?', a: 'Treat that as useful feedback. Recheck your answers, inspect the explanations, and broaden your research rather than forcing a match.' },
    ],
  },
};
