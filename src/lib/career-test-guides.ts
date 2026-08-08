export type CareerTestGuideStage = 'before' | 'during' | 'after';

export type CareerTestGuide = {
  slug: string;
  stage: CareerTestGuideStage;
  title: string;
  description: string;
  eyebrow: string;
  h1: string;
  intro: string;
  shortAnswer: string;
  sections: readonly {
    heading: string;
    paragraphs: readonly string[];
    bullets?: readonly string[];
  }[];
  faq: readonly { q: string; a: string }[];
  relatedSlugs: readonly string[];
};

export const careerTestGuides = [
  {
    slug: 'what-is-a-career-test',
    stage: 'before',
    title: 'What Is a Career Test? Uses, Limits, and Next Steps',
    description: 'Learn what a career test measures, what results can and cannot tell you, and how to use an assessment as a practical starting point.',
    eyebrow: 'Before the test',
    h1: 'What Is a Career Test and What Can It Tell You?',
    intro: 'A career test organizes patterns in your interests, work style, values, and strengths into directions you can investigate. It should support reflection—not declare one permanent answer about your future.',
    shortAnswer: 'A career test is a self-exploration tool that compares your answers with career-related patterns or frameworks. It can suggest questions and directions to explore, but it cannot predict success, guarantee fit, or replace your judgment and real-world research.',
    sections: [
      { heading: 'What a career test usually measures', paragraphs: ['Different assessments focus on different signals. Some emphasize interests, while others examine personality, work values, skills, preferred environments, or a combination of these areas. The method should be explained clearly enough that you understand where the result came from.'], bullets: ['Activities and subjects that hold your attention', 'Preferred pace, structure, and collaboration style', 'Values such as autonomy, stability, service, or achievement', 'Strengths you use to solve problems and complete work'] },
      { heading: 'What useful results look like', paragraphs: ['Useful results show the connection between your answers and each suggested direction. They describe patterns, trade-offs, and questions to investigate instead of presenting a mysterious score or a single perfect job.', 'A strong result gives you several plausible options and practical next steps, such as reading role profiles, speaking with people in the field, trying a small project, or comparing required skills with your current evidence.'] },
      { heading: 'What a career test cannot decide', paragraphs: ['No assessment can know every constraint that shapes a career decision. Location, pay needs, health, family responsibilities, education access, labor-market conditions, and personal priorities require context beyond a questionnaire.', 'Treat confident predictions carefully. A test cannot guarantee satisfaction, income, hiring outcomes, or long-term success. It also should not be used as a professional diagnosis.'] },
      { heading: 'How to use a career test well', paragraphs: ['Answer from your usual experience rather than the person you think an employer wants. Review the explanations, note what feels accurate or surprising, and test the strongest ideas against real role information.', 'Keep the result as one input. Combine it with career research, conversations, experiments, and your own constraints before making a major decision.'] },
    ],
    faq: [
      { q: 'Is a career test the same as career counseling?', a: 'No. A test is a structured self-exploration tool. A qualified counselor can discuss your individual circumstances, barriers, goals, and decision process in more depth.' },
      { q: 'Can a career test tell me the one right job?', a: 'No. Most people can fit more than one direction, and fit changes with role design, team, life stage, and priorities.' },
      { q: 'Are free career tests useful?', a: 'They can be useful when the method, result boundaries, and next steps are clear. Price alone does not establish validity or usefulness.' },
      { q: 'What should I do with my result?', a: 'Choose a small number of directions to research, compare the fit explanation with your experience, and take one low-risk next step for each promising option.' },
    ],
    relatedSlugs: ['how-to-choose-a-career-test', 'how-to-answer-career-test-questions', 'how-to-interpret-career-test-results'],
  },
  {
    slug: 'how-to-choose-a-career-test',
    stage: 'before',
    title: 'How to Choose a Career Test: A Practical Checklist',
    description: 'Choose a career test by checking its purpose, method, privacy, result depth, limits, and whether the next steps fit your real decision.',
    eyebrow: 'Before the test',
    h1: 'How to Choose a Career Test',
    intro: 'The best career test is not the one that promises a perfect job. It is the one whose purpose, questions, explanation, privacy choices, and next steps match the decision you are trying to make.',
    shortAnswer: 'Choose a career test that explains what it measures, shows how answers connect to results, protects your data, avoids outcome guarantees, and gives practical options you can research. Prefer a test you can start without surrendering unnecessary personal information.',
    sections: [
      { heading: 'Start with the decision you need to make', paragraphs: ['A student exploring broad fields needs something different from an experienced worker considering a career change. Decide whether you need new ideas, confirmation of work preferences, a comparison of several paths, or a starting point for skill planning.', 'A test should help with that bounded task. If your main problem is salary, location, visa eligibility, or a specific credential, direct research may be more useful than another personality-style questionnaire.'] },
      { heading: 'Check the method and result explanation', paragraphs: ['Look for a plain-language description of the signals being measured. Established frameworks can provide structure, but the result still needs an understandable explanation rather than an unexplained label.', 'Preview a sample result when one is available. Check whether it shows fit reasons, trade-offs, alternative paths, and next steps—not only a ranked list or percentage.'] },
      { heading: 'Review privacy and commercial boundaries', paragraphs: ['You should know whether sign-up is required, what information is collected, how long it is retained, and whether optional analytics can be declined. A free test should state what is genuinely free before you begin.', 'Be cautious when a service requests a resume, identity details, or payment information before those are necessary for your chosen task. Read the privacy, refund, and AI-use disclosures before buying an expanded report.'] },
      { heading: 'Use a simple quality checklist', paragraphs: ['Choose the option that gives you enough clarity to act without overstating certainty. A responsible tool makes its limitations visible and allows you to disagree with the result.'], bullets: ['Clear purpose and approximate completion time', 'Questions relevant to the stated method', 'Explainable matches rather than a black-box verdict', 'No guarantee of job fit, hiring, or income', 'Useful free result and transparent optional pricing', 'Concrete next steps for real-world investigation'] },
    ],
    faq: [
      { q: 'Which career test is most accurate?', a: 'There is no universally most accurate test for every purpose. Evaluate whether the method, questions, explanations, and limits fit the decision you need to make.' },
      { q: 'Should a career test require an account?', a: 'Not necessarily. Basic exploration can often begin anonymously. An account may be reasonable for saving private results or buying an optional service, but the reason should be clear.' },
      { q: 'How many questions should a career test have?', a: 'Length alone does not prove quality. The questions should cover the stated signals without unnecessary repetition and should take a clearly disclosed amount of time.' },
      { q: 'Should I take more than one career test?', a: 'You can compare tests that measure different things, but avoid collecting endless results. Use recurring themes to choose a few real-world experiments.' },
    ],
    relatedSlugs: ['what-is-a-career-test', 'how-long-does-a-career-test-take', 'what-to-do-after-a-career-test'],
  },
  {
    slug: 'how-to-answer-career-test-questions',
    stage: 'during',
    title: 'How to Answer Career Test Questions Honestly',
    description: 'Answer career test questions from your usual preferences, separate ability from enjoyment, and avoid choosing what sounds most impressive.',
    eyebrow: 'During the test',
    h1: 'How to Answer Career Test Questions Honestly',
    intro: 'Career test questions are most useful when your answers reflect your usual preferences and real experience. There is no employer watching, and there is rarely one socially correct response.',
    shortAnswer: 'Answer based on what is generally true for you, not your best day, worst day, idealized self, or current job title. Separate what you can do from what you enjoy, use the full response scale, and avoid overthinking small differences.',
    sections: [
      { heading: 'Use your usual pattern as the reference', paragraphs: ['Think across multiple settings and recent experiences. One unusually good project or stressful week should not define every answer. Choose the response that best represents your recurring pattern.', 'When a question depends heavily on context, ask which answer is true more often. If the test allows only one choice, select the closest fit and remember that no single item determines the entire result.'] },
      { heading: 'Separate skill, interest, and obligation', paragraphs: ['You may be good at work you do not enjoy, or interested in work you have not learned yet. Read each question carefully to see whether it asks what you like, what you value, how you behave, or what you can do.', 'Do not answer every item according to your current job duties. Career exploration is partly about noticing preferences that your present role does not use.'] },
      { heading: 'Avoid performing for an imaginary employer', paragraphs: ['Choosing the most ambitious, outgoing, analytical, or helpful-sounding response does not create a better profile. It creates a less useful one. Opposite preferences can both fit valuable careers.', 'Use the full scale when it reflects your experience. Repeatedly choosing the middle to avoid commitment can hide meaningful differences, while extreme answers on every item can overstate them.'] },
      { heading: 'Pause only when it improves accuracy', paragraphs: ['Read each item once, identify what it is asking, and answer without trying to reverse-engineer the scoring. If you become tired or start clicking automatically, take a short pause if the assessment supports it.', 'Before submitting, review only clearly accidental responses. Changing answers to force a preferred result defeats the purpose of the exercise.'] },
    ],
    faq: [
      { q: 'Are there right or wrong answers on a career test?', a: 'Usually no. Preference and self-reflection items are designed to describe patterns, not test professional knowledge.' },
      { q: 'Should I answer for my current job or ideal job?', a: 'Answer from your usual preferences unless the question explicitly asks about a particular context. Do not limit every response to your current title.' },
      { q: 'What if two answers both fit me?', a: 'Choose the one that is true more often or more important to you. One close choice will not normally determine the complete result.' },
      { q: 'Can I retake the test with different answers?', a: 'You can retake it when your circumstances genuinely change or you misunderstood the questions. Retaking only to obtain a desired match is less informative.' },
    ],
    relatedSlugs: ['what-is-a-career-test', 'how-long-does-a-career-test-take', 'how-to-interpret-career-test-results'],
  },
  {
    slug: 'how-long-does-a-career-test-take',
    stage: 'during',
    title: 'How Long Does a Career Test Take? Plan Your Time',
    description: 'Understand typical career test length, how to prepare a focused session, when to pause, and why completion time alone does not prove quality.',
    eyebrow: 'During the test',
    h1: 'How Long Does a Career Test Take?',
    intro: 'A focused online career test often takes about 10 to 30 minutes, but length varies with the number and type of questions. The goal is enough time to answer thoughtfully without turning each item into a major decision.',
    shortAnswer: 'Plan 10 to 30 uninterrupted minutes for most self-guided career tests and check the stated estimate before starting. This AI Career Test contains 40 focused questions and is designed to take about 10 minutes for most people.',
    sections: [
      { heading: 'Why completion times differ', paragraphs: ['A short interest quiz may take only a few minutes. A broader assessment that combines interests, personality signals, values, and strengths will usually take longer. Open-ended writing and timed ability tasks add more time than rating-scale questions.', 'Reading speed, accessibility needs, language familiarity, and interruptions also affect completion time. Your pace does not make a result better or worse.'] },
      { heading: 'Set up a useful ten-minute session', paragraphs: ['Choose a quiet moment when you are not rushing toward another commitment. Close unrelated tabs and silence avoidable notifications. You do not need extensive preparation, a resume, or detailed career research to answer preference questions.', 'Read the privacy and result boundaries first so you know whether the test is free, whether an account is required, and what you will receive at the end.'] },
      { heading: 'Know when to pause or continue', paragraphs: ['Continue when you are considering each item but not overanalyzing it. Pause if you notice yourself clicking randomly, misunderstanding repeated questions, or answering only from a temporary mood.', 'If progress is not saved, a brief reset at your desk may be safer than leaving the session. Check the product behavior before closing the page.'] },
      { heading: 'Do not confuse length with quality', paragraphs: ['More questions can improve coverage, but repetition and vague wording do not automatically produce a useful result. A shorter test can still be valuable when it has a clear purpose and transparent limitations.', 'Judge the experience by whether the questions match the promised framework and whether the result explains its reasoning and next steps.'] },
    ],
    faq: [
      { q: 'Can I complete a career test in 10 minutes?', a: 'Yes. Many focused rating-scale tests, including this 40-question assessment, are designed for completion in about 10 minutes.' },
      { q: 'Should I answer career test questions quickly?', a: 'Answer at a natural pace. Avoid both random clicking and prolonged attempts to identify a perfect response.' },
      { q: 'Do I need to prepare before taking a career test?', a: 'Usually no. Set aside uninterrupted time and answer from your normal experience. A resume is not required for this free assessment.' },
      { q: 'Is a longer career test more accurate?', a: 'Not automatically. Relevance, question quality, method, explanation, and honest responses matter more than length alone.' },
    ],
    relatedSlugs: ['how-to-choose-a-career-test', 'how-to-answer-career-test-questions', 'what-to-do-after-a-career-test'],
  },
  {
    slug: 'how-to-interpret-career-test-results',
    stage: 'after',
    title: 'How to Interpret Career Test Results',
    description: 'Read career test results as patterns and hypotheses, compare fit reasons and trade-offs, and turn matches into informed research.',
    eyebrow: 'After the test',
    h1: 'How to Interpret Career Test Results',
    intro: 'Career test results are most useful as a map of patterns to investigate. Read the reasoning behind each match, not only the rank, percentage, or job title at the top of the page.',
    shortAnswer: 'Interpret your result by reviewing the strongest interest, work-style, value, and skill patterns; checking why each career was suggested; and comparing those explanations with your real experience. Treat matches as hypotheses for research, not instructions or predictions.',
    sections: [
      { heading: 'Start with the underlying signals', paragraphs: ['Read the profile before the career list. Look for themes that appear across interests, preferred environments, values, and strengths. A recurring pattern is usually more informative than one isolated score.', 'Notice tensions too. You may value both autonomy and stability, or enjoy creative work but prefer clear structure. A useful result should help you explore those trade-offs rather than erase them.'] },
      { heading: 'Read match reasons, not just rankings', paragraphs: ['A career title can contain many different jobs and work environments. Review which parts of the role connect to your answers and which assumptions still need checking.', 'Small differences between nearby rankings are rarely a reason to dismiss an option. Compare the daily tasks, work setting, entry requirements, and growth path instead of treating the order as a final verdict.'] },
      { heading: 'Separate agreement, surprise, and disagreement', paragraphs: ['Mark the results that feel consistent with your experience, the ones that are interesting but unfamiliar, and the ones that appear wrong. Each category gives you a different question to investigate.', 'Disagreement is useful evidence. It may reflect a misunderstood question, an incomplete model, a role stereotype, or a preference that changes by context. You do not need to accept every suggestion.'] },
      { heading: 'Convert the result into research', paragraphs: ['Choose two or three directions rather than researching every match. For each one, read several role descriptions, compare required skills, speak with someone familiar with the work when possible, and try a low-cost task or project.', 'Record what strengthens or weakens the fit. Real evidence from those steps should carry more weight than the original ranking.'] },
    ],
    faq: [
      { q: 'What does a career match percentage mean?', a: 'It is usually a tool-specific comparison, not a universal probability of success or satisfaction. Read the product explanation and fit reasons.' },
      { q: 'What if I disagree with my career test results?', a: 'You do not have to accept them. Check the underlying signals, identify the source of disagreement, and use real role research to decide whether the suggestion deserves further attention.' },
      { q: 'Should I choose the top career result?', a: 'Not automatically. Compare several plausible options with your constraints, required preparation, daily tasks, and real-world evidence.' },
      { q: 'Can career test results change?', a: 'Yes. Preferences, values, skills, and circumstances can change. Results may also differ across tools because they measure and weight signals differently.' },
    ],
    relatedSlugs: ['what-is-a-career-test', 'how-to-answer-career-test-questions', 'what-to-do-after-a-career-test'],
  },
  {
    slug: 'what-to-do-after-a-career-test',
    stage: 'after',
    title: 'What to Do After a Career Test: 7 Practical Steps',
    description: 'Turn career test results into research, conversations, skill evidence, and low-risk experiments before making a major career decision.',
    eyebrow: 'After the test',
    h1: 'What to Do After a Career Test',
    intro: 'The result is the start of career exploration, not the finish. The next task is to turn a few promising directions into evidence you can compare against your priorities and constraints.',
    shortAnswer: 'After a career test, review the fit reasons, shortlist two or three directions, research real work and requirements, speak with informed people, try a small experiment, identify one skill gap, and set a dated next decision point.',
    sections: [
      { heading: '1. Review the explanation and choose a shortlist', paragraphs: ['Write down the patterns that feel accurate, the suggestions that surprise you, and any results you reject. Then choose two or three directions with reasons strong enough to investigate.', 'Keep at least one adjacent option rather than selecting only the highest-ranked title. Similar strengths can appear in different industries, functions, and work settings.'] },
      { heading: '2. Research the real work and entry path', paragraphs: ['Read multiple current job descriptions and credible occupational profiles. Compare daily tasks, working conditions, common qualifications, pay ranges, location constraints, and progression—not only the title.', 'Build a simple evidence table: what attracts you, what concerns you, what you already demonstrate, and what remains unknown. This prevents one appealing detail from controlling the decision.'] },
      { heading: '3. Gather human and practical evidence', paragraphs: ['Ask someone familiar with the role about a normal week, difficult parts of the work, how people enter, and what newcomers often misunderstand. Treat one conversation as a perspective, not universal truth.', 'Try a low-risk experiment such as a short course module, volunteer task, job shadow, small portfolio project, or realistic work sample. Notice both performance and energy.'] },
      { heading: '4. Choose the next bounded action', paragraphs: ['Identify one gap that matters across your shortlist and choose a small way to test or build it. Set a date to review the evidence rather than committing immediately to a costly program or resignation.', 'If the direction remains promising, update your resume with truthful evidence, prepare role-specific questions, and make a 30-day plan. If the evidence weakens the fit, return to the shortlist and investigate the next option.'], bullets: ['One person to contact', 'One real task to try', 'One skill or requirement to verify', 'One date for the next decision'] },
    ],
    faq: [
      { q: 'How many careers should I research after a test?', a: 'Two or three is usually enough to compare meaningful alternatives without creating an unmanageable list.' },
      { q: 'Should I change careers based on a test result?', a: 'No major decision should rely on a test alone. Combine the result with role research, practical experiments, financial constraints, and informed conversations.' },
      { q: 'What if none of the matches feel right?', a: 'Review the underlying patterns, identify what is missing, and explore adjacent roles or a different assessment purpose. The disagreement itself is useful information.' },
      { q: 'When should I retake a career test?', a: 'Retake it when your circumstances or priorities materially change, or when you realize you misunderstood the first questions—not simply to obtain a preferred answer.' },
    ],
    relatedSlugs: ['how-to-interpret-career-test-results', 'how-to-choose-a-career-test', 'what-is-a-career-test'],
  },
] as const satisfies readonly CareerTestGuide[];

export const careerTestGuidePaths = careerTestGuides.map(({ slug }) => `/resources/career-test/${slug}`);

export function getCareerTestGuide(slug: string): CareerTestGuide | undefined {
  return careerTestGuides.find((guide) => guide.slug === slug);
}
