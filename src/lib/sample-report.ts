export const sampleReportSections = [
  { id: 'executive-summary', title: 'Executive summary and limits' },
  { id: 'interests', title: 'Interests' },
  { id: 'personality', title: 'Personality and work style' },
  { id: 'work-values', title: 'Work values' },
  { id: 'skills-ai', title: 'Skills and AI readiness' },
  { id: 'career-matches', title: 'Top 5 career matches' },
  { id: 'skill-gaps', title: 'Skill gaps and development' },
  { id: 'ai-risk', title: 'AI risk and leverage' },
  { id: 'roadmap', title: '30/60/90-day roadmap' },
  { id: 'resume-interview', title: 'Resume and interview themes' },
] as const;

export const sampleDimensionGroups = {
  interests: [
    { label: 'Investigative', score: 88, note: 'Enjoys researching unclear problems and comparing evidence.' },
    { label: 'Artistic', score: 84, note: 'Prefers creating and improving ideas rather than following one fixed answer.' },
    { label: 'Social', score: 76, note: 'Gains energy from understanding people and making information useful.' },
    { label: 'Enterprising', score: 61, note: 'Can advocate for a direction, but may not want persuasion to dominate the role.' },
    { label: 'Conventional', score: 54, note: 'Uses structure as support without wanting highly repetitive work.' },
    { label: 'Realistic', score: 47, note: 'May prefer conceptual and digital work over equipment-heavy tasks.' },
  ],
  personality: [
    { label: 'Openness', score: 86, note: 'Likely to engage with new ideas, ambiguity, and multiple perspectives.' },
    { label: 'Conscientiousness', score: 74, note: 'Can organize work and follow through when the outcome is meaningful.' },
    { label: 'Agreeableness', score: 78, note: 'Tends to consider user and team needs while evaluating a solution.' },
    { label: 'Emotional stability', score: 67, note: 'May work best with clear feedback loops during uncertain projects.' },
  ],
  values: [
    { label: 'Growth', score: 89, note: 'Learning and visible skill development are high-priority rewards.' },
    { label: 'Autonomy', score: 83, note: 'Values room to choose methods and shape the work.' },
    { label: 'Impact', score: 81, note: 'Wants to see how the work helps people or improves a system.' },
    { label: 'Stability', score: 62, note: 'Needs reasonable predictability, but not at the cost of all experimentation.' },
  ],
  skills: [
    { label: 'Communication', score: 82, note: 'Can translate complex material into language others can act on.' },
    { label: 'Analysis', score: 79, note: 'Comfortable comparing evidence and finding patterns.' },
    { label: 'Planning', score: 72, note: 'Can break a broad problem into workable stages.' },
    { label: 'Adaptability', score: 81, note: 'Learns from feedback and adjusts direction without losing the goal.' },
  ],
  ai: [
    { label: 'Learning', score: 84 },
    { label: 'Output judgment', score: 78 },
    { label: 'Privacy awareness', score: 73 },
    { label: 'Execution', score: 76 },
  ],
} as const;

export const sampleCareerMatches = [
  {
    title: 'Product Designer', score: 88,
    fits: ['Creative problem solving', 'User-centered research', 'Clear visual communication'],
    evidence: 'High investigative, artistic, and social signals support work that connects user evidence to designed solutions.',
    tradeoff: 'The role requires repeated critique and negotiation; strong ideas still need to survive technical and business constraints.',
    experiment: 'Redesign one small digital flow, test it with three people, and document what changed after feedback.',
  },
  {
    title: 'Customer Insights Researcher', score: 84,
    fits: ['Pattern analysis', 'Interviewing', 'Evidence synthesis'],
    evidence: 'Investigative curiosity and people-centered communication fit the work of turning customer behavior into usable findings.',
    tradeoff: 'Some projects involve long periods of recruiting, transcription, and stakeholder alignment before insights become action.',
    experiment: 'Interview five users about one recurring problem, code the responses, and present three evidence-backed themes.',
  },
  {
    title: 'Learning Experience Designer', score: 81,
    fits: ['Structured creativity', 'Explaining complexity', 'Learning impact'],
    evidence: 'Communication strength, growth values, and creative structure support designing learning that changes what people can do.',
    tradeoff: 'Success depends on measuring learning outcomes, not only producing engaging content or attractive lessons.',
    experiment: 'Create a 15-minute learning module, observe two learners use it, and revise the confusing step.',
  },
  {
    title: 'Content Strategist', score: 78,
    fits: ['Information architecture', 'Audience empathy', 'Editorial judgment'],
    evidence: 'The profile combines analytical organization with an interest in making complex information understandable and useful.',
    tradeoff: 'The work can include governance, audits, and stakeholder review—not only writing new material.',
    experiment: 'Audit ten pages from one website and propose a clearer content structure with measurable success criteria.',
  },
  {
    title: 'Service Designer', score: 76,
    fits: ['Systems thinking', 'Journey mapping', 'Cross-team facilitation'],
    evidence: 'Impact, autonomy, research, and communication signals support improving experiences that span several teams and touchpoints.',
    tradeoff: 'Results may be slow because implementation often depends on operations, policy, and several owners.',
    experiment: 'Map one real service journey, identify two failure points, and validate the map with a frontline participant.',
  },
] as const;

export const sampleRoadmap = [
  {
    days: 'Days 1–30', title: 'Validate the directions', outcome: 'A ranked shortlist supported by real role evidence.',
    actions: ['Compare 12 current job descriptions across the top three matches.', 'Speak with two people doing adjacent work.', 'Record repeated tasks, skills, constraints, and open questions.'],
  },
  {
    days: 'Days 31–60', title: 'Build proof of work', outcome: 'One reviewable project and feedback from relevant people.',
    actions: ['Choose one role-specific skill gap.', 'Complete a small project that produces a concrete artifact.', 'Ask two practitioners to review the artifact against role expectations.'],
  },
  {
    days: 'Days 61–90', title: 'Choose the next move', outcome: 'A continue, adjust, or adjacent-path decision.',
    actions: ['Compare evidence gained against the original assumptions.', 'Update resume bullets with truthful actions and outcomes.', 'Set the next measurable 30-day target for learning or applications.'],
  },
] as const;

export const sampleWorksheets = [
  'Career reflection worksheet',
  'Role comparison worksheet',
  'Skill-gap sprint',
  '30/60/90-day trackers',
  'Resume evidence planner',
  'Interview story planner',
  'Weekly career review',
] as const;
