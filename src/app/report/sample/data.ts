// Illustrative profile shared with the static sample PDF. No personal assessment data.
export const roles = [
  {
    title: 'Survey Researchers',
    score: 96,
    scores: [98, 92, 93],
    art: '/report-art/19-3022.00.jpg',
    work: 'Survey researchers turn an information need into questions people can answer. The output might be a short brief explaining why reported demand changed. In one team you could design and interpret the study, while in another you could spend much of the week organizing collection.',
    evidence:
      'Your investigative interests could make it rewarding to trace a surprising response back to the wording. Your interest in organized information may also help sustain attention through coding checks. Whether you enjoy revising the same question repeatedly is still open.',
    friction:
      'Recruitment and follow-up can take time away from design. This matters if the appeal of the role is deciding what to measure and interpreting the findings. Ask how the workload changes when response rates fall behind expectations.',
    filter:
      'Look for questionnaire design, pretesting and sampling in the responsibilities. Ask who handles collection when a study is in the field. A research title alone may conceal a role centered on scheduling interviews.',
    readiness:
      'A useful starting skill is translating a broad question into one precise measure. Evidence of readiness would include recognizing when an item asks about two things at once and explaining why separating them changes what can be concluded.',
    trajectory:
      'Methods specialists focus on how questions and samples affect validity. A research lead may spend more time deciding what a client needs to know and explaining uncertainty. Your preference for technical detail or decision making can guide this choice.',
  },
  {
    title: 'Operations Research Analysts',
    score: 93,
    scores: [96, 89, 86],
    art: '/report-art/15-2031.00.jpg',
    work: 'An operations research analyst might compare several ways to allocate limited capacity. A planner needs to see which option meets demand and what it sacrifices. Some roles emphasize model design, while others involve explaining why a proposed solution would be difficult to implement.',
    evidence:
      'Checking whether a conclusion follows from evidence fits your analytical confidence. Breaking a problem into constraints also draws on planning. The test leaves open whether formalizing those constraints mathematically would hold your attention.',
    friction:
      'A mathematically attractive recommendation may fail when it meets a practical restriction. If you prefer a clear final answer, repeated revisions after discussions with operating teams may feel costly. Find out how frequently the model is revisited.',
    filter:
      'Look for optimization, simulation and scenario analysis. Ask whether analysts define the problem or mainly update parameters in an existing tool. Those responsibilities offer very different levels of independence.',
    readiness:
      'The central skill is representing a real limit accurately. A useful signal of readiness is being able to explain what a model assumes and how a recommendation changes if that assumption is wrong.',
    trajectory:
      'You could deepen your knowledge of optimization methods or move toward operational planning. Method design rewards sustained mathematical work. Planning places greater weight on choosing a workable trade-off and explaining it to the people affected.',
  },
  {
    title: 'Business Intelligence Analysts',
    score: 89,
    scores: [91, 91, 79],
    art: '/report-art/15-2051.01.jpg',
    work: 'Business intelligence analysts turn existing records into reports people use regularly. A team might need to know whether a change in customer activity is genuine. The analyst checks how the measure was calculated and explains the difference before anyone changes course.',
    evidence:
      'Your interest in consistent records and confidence with simple scripts could help when two reports disagree. It is less clear whether you would enjoy maintaining the same measures over many reporting cycles.',
    friction:
      'Recurring requests can crowd out exploratory analysis. A role that promises insight may involve a large queue of dashboard updates. Check how often analysts get time to investigate a new question.',
    filter:
      'Search for metric definitions, data quality and decision support. Ask for an example of a recent report that led to a change. The answer can distinguish an advisory role from a reporting service.',
    readiness:
      'Consistent measurement matters more than a polished chart. Readiness includes explaining which records count, how duplicates are treated and whether the same definition holds across the periods being compared.',
    trajectory:
      'One direction leads toward reliable data models and shared metrics. Another brings you closer to decisions about products or services. Choose according to whether consistency across systems or interpreting unexpected changes interests you more.',
  },
  {
    title: 'Economists',
    score: 89,
    scores: [92, 86, 80],
    art: '/report-art/19-3011.00.jpg',
    work: 'Economists use data and models to examine changes in markets or policy. A brief might explain which groups appear to be affected by a change and which other explanations remain plausible. The balance between modeling and writing varies across teams.',
    evidence:
      'Your curiosity about causes and your confidence explaining evidence could support policy analysis. Community impact may also matter to you. The assessment cannot establish whether extended study of economic theory would be rewarding.',
    friction:
      'Even careful work may leave several explanations open. If you want to see the effect of a recommendation quickly, look into the length of the research cycle and how close the team is to decisions.',
    filter:
      'Look for policy evaluation, economic research or forecasting. Ask what share of the role involves developing assumptions, maintaining a dataset or writing for decision makers. Check formal entry requirements in your target market.',
    readiness:
      'A starting point is understanding how comparisons support a claim. Credible evidence would include being able to explain why two groups may differ even before a policy takes effect.',
    trajectory:
      'Specialization can mean building stronger statistical methods or developing expertise in a policy area. The first offers depth in how claims are tested. The second emphasizes how findings inform choices in a particular setting.',
  },
  {
    title: 'Intelligence Analysts',
    score: 88,
    scores: [93, 81, 75],
    art: '/report-art/33-3021.06.jpg',
    work: 'Intelligence analysts compare accounts and summarize what the available evidence supports. A typical judgment may need to distinguish independently confirmed facts from several accounts repeating one original source. The reader needs a clear account of what is still uncertain.',
    evidence:
      'Your interest in organizing information and checking conclusions may suit source comparison. The key unknown is whether you enjoy reaching a provisional judgment when some of the evidence cannot be reconciled.',
    friction:
      'Deadlines may arrive well before the evidence is complete. If predictable hours matter to you, investigate whether the team works to regular review cycles or responds to frequent urgent requests.',
    filter:
      'Look for source evaluation, analytical writing and structured review. Ask whether the main output is a recurring assessment or a rapid briefing. Verify any specific eligibility conditions directly in the posting.',
    readiness:
      'Clear judgment depends on separating a claim from its support. A credible example would show why two public summaries of the same study do not count as independent confirmation.',
    trajectory:
      'Some analysts deepen their expertise in a subject area. Others move toward reviewing the quality of assessments across a team. Consider whether you would prefer following a topic over time or refining how conclusions are checked.',
  },
] as const;
export const slides = [
  {
    p: 1,
    label: 'Report cover',
    src: '/sample-career-report-preview.jpg',
  },
  {
    p: 2,
    label: 'Career direction',
    src: '/sample/page-2.jpg',
  },
  {
    p: 3,
    label: 'Interest profile',
    src: '/sample/page-3.jpg',
  },
  {
    p: 7,
    label: 'Career breakdown',
    src: '/sample/page-7.jpg',
  },
  {
    p: 22,
    label: 'Comparing careers',
    src: '/sample/page-22.jpg',
  },
  {
    p: 24,
    label: 'The next 90 days',
    src: '/sample/page-24.jpg',
  },
] as const;
