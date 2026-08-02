export type CoachResourceKind = 'Book' | 'Course' | 'On-site' | 'Project';

export interface CoachValuePlan {
  targetCareerId: string;
  careerLabel: string;
  skills: Array<{ stage: string; name: string; outcome: string }>;
  resources: Array<{ kind: CoachResourceKind; title: string; why: string; href?: string }>;
  weeks: Array<{
    week: number;
    outcome: string;
    tasks: Array<{ day: string; title: string; doneWhen: string; alternative: string }>;
  }>;
}

const resourceKinds: CoachResourceKind[] = ['Book', 'Course', 'On-site', 'Project'];
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;

export function storedCoachValuePlan(value: unknown): CoachValuePlan | null {
  if (!value || typeof value !== 'object') return null;
  const plan = value as Partial<CoachValuePlan>;
  if (!text(plan.targetCareerId, 80) || !text(plan.careerLabel, 120)
    || !Array.isArray(plan.skills) || plan.skills.length !== 3
    || !plan.skills.every((item) => text(item?.stage, 80) && text(item?.name, 180) && text(item?.outcome, 400))
    || !Array.isArray(plan.resources) || plan.resources.length !== 4
    || !plan.resources.every((item) => resourceKinds.includes(item?.kind) && text(item?.title, 300) && text(item?.why, 500) && (item.href === undefined || item.href === '/growth/library'))
    || !Array.isArray(plan.weeks) || plan.weeks.length !== 4
    || !plan.weeks.every((week, index) => week?.week === index + 1 && text(week?.outcome, 500) && Array.isArray(week.tasks) && week.tasks.length === 2
      && week.tasks.every((task) => text(task?.day, 40) && text(task?.title, 400) && text(task?.doneWhen, 600) && text(task?.alternative, 600)))) return null;
  return plan as CoachValuePlan;
}

type RolePack = {
  match: RegExp;
  skills: [string, string, string];
  book: string;
  course: string;
  project: string;
  artifact: string;
};

const packs: RolePack[] = [
  {
    match: /data|analyst|business-intelligence|statistic/,
    skills: ['SQL and data cleaning', 'Analysis and metric design', 'Data visualization and insight storytelling'],
    book: 'Storytelling with Data by Cole Nussbaumer Knaflic',
    course: 'A project-based SQL and data analysis course with practice datasets',
    project: 'Analyze one public dataset and publish a one-page decision brief',
    artifact: 'analysis notebook and one-page decision brief',
  },
  {
    match: /design|ux|ui|creative|visual/,
    skills: ['User research and problem framing', 'Interaction and visual design', 'Prototype testing and portfolio storytelling'],
    book: 'The Design of Everyday Things by Don Norman',
    course: 'A hands-on UX course that includes research, wireframes, and usability testing',
    project: 'Redesign one small user flow and document the evidence behind each decision',
    artifact: 'tested prototype and concise case study',
  },
  {
    match: /product|program|project-manager|operations/,
    skills: ['Customer and problem discovery', 'Prioritization and product metrics', 'Cross-functional delivery communication'],
    book: 'Inspired by Marty Cagan',
    course: 'A product discovery and metrics course with hands-on case exercises',
    project: 'Write a product brief for one real user problem and test it with three people',
    artifact: 'tested product brief and learning summary',
  },
  {
    match: /software|developer|engineer|web|cloud|security|machine-learning|ai-/,
    skills: ['Programming and system fundamentals', 'Testing, debugging, and version control', 'Building and explaining a production-shaped project'],
    book: 'The Pragmatic Programmer by David Thomas and Andrew Hunt',
    course: 'A build-first software course with exercises, tests, and code review',
    project: 'Build one small deployed tool that solves a specific user problem',
    artifact: 'deployed project, tests, and technical readme',
  },
  {
    match: /marketing|growth|content|seo|social|brand|sales/,
    skills: ['Audience and market research', 'Channel execution and copy', 'Experiment measurement and iteration'],
    book: 'Obviously Awesome by April Dunford',
    course: 'A practical marketing analytics course with campaign experiments',
    project: 'Run one small audience experiment and turn the results into a recommendation',
    artifact: 'campaign brief, result dashboard, and recommendation',
  },
];

const fallback: RolePack = {
  match: /.*/,
  skills: ['Role and domain fundamentals', 'Evidence-building through practical work', 'Clear communication and stakeholder feedback'],
  book: 'Designing Your Life by Bill Burnett and Dave Evans',
  course: 'An introductory, project-based course for the target role',
  project: 'Complete one realistic work sample and ask a practitioner for feedback',
  artifact: 'work sample and feedback-based revision',
};

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'career-direction';
}

function labelFrom(value: string): string {
  if (/\s/.test(value.trim())) return value.trim();
  return value.split('-').filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

export function buildCoachValuePlan(career: string): CoachValuePlan {
  const targetCareerId = slugify(career);
  const careerLabel = labelFrom(career);
  const pack = packs.find((candidate) => candidate.match.test(targetCareerId)) || fallback;
  const [foundation, applied, proof] = pack.skills;

  return {
    targetCareerId,
    careerLabel,
    skills: [
      { stage: '1 · Foundation', name: foundation, outcome: `Understand the core language and decisions used in ${careerLabel} work.` },
      { stage: '2 · Applied practice', name: applied, outcome: 'Use the skill on a small, realistic problem instead of only consuming lessons.' },
      { stage: '3 · Proof of work', name: proof, outcome: `Produce evidence you can explain to a ${careerLabel} practitioner or interviewer.` },
    ],
    resources: [
      { kind: 'Book', title: pack.book, why: 'Use it as a reference; capture three ideas that change how you approach the work.' },
      { kind: 'Course', title: pack.course, why: 'Choose one course only and prioritize exercises over completion badges.' },
      { kind: 'On-site', title: `${careerLabel} career guide and Career Library`, why: 'Compare the role expectations with your assessment direction before investing more time.', href: '/growth/library' },
      { kind: 'Project', title: pack.project, why: `This becomes your first ${pack.artifact}.` },
    ],
    weeks: [
      {
        week: 1,
        outcome: `Confirm what entry-level ${careerLabel} work requires and choose one skill gap.`,
        tasks: [
          { day: 'Day 1', title: `Review three current ${careerLabel} role descriptions`, doneWhen: 'You have a list of five repeated responsibilities and five repeated skills.', alternative: 'If three roles feel overwhelming, review one role and mark only the repeated nouns and verbs.' },
          { day: 'Day 3', title: `Practice the foundation: ${foundation}`, doneWhen: 'You complete one small exercise and write down what you can now do without help.', alternative: 'If you lack a course or tool, use a free tutorial and reproduce one worked example.' },
        ],
      },
      {
        week: 2,
        outcome: `Apply ${applied.toLowerCase()} to a realistic, bounded problem.`,
        tasks: [
          { day: 'Day 8', title: `Choose the scope for: ${pack.project}`, doneWhen: 'The project has one user, one problem, one deliverable, and a seven-day scope.', alternative: 'If the project is too large, reduce it to one page, one flow, one dataset, or one experiment.' },
          { day: 'Day 11', title: 'Create the first working draft', doneWhen: 'A reviewer can open the draft and understand the problem, approach, and current result.', alternative: 'If blocked by tools, make a low-fidelity version with a document, spreadsheet, or sketch.' },
        ],
      },
      {
        week: 3,
        outcome: `Turn the draft into credible ${careerLabel} evidence through feedback.`,
        tasks: [
          { day: 'Day 15', title: 'Ask one relevant person for focused feedback', doneWhen: 'You receive an answer to two specific questions about clarity and usefulness.', alternative: 'If no practitioner is available, use a peer or compare the work against two strong public examples.' },
          { day: 'Day 18', title: 'Revise the work using the strongest feedback', doneWhen: 'You document at least two changes and why each change improved the work.', alternative: 'If feedback conflicts, choose the change tied most directly to the target user or role requirement.' },
        ],
      },
      {
        week: 4,
        outcome: `Package the ${pack.artifact} and use it in one real career action.`,
        tasks: [
          { day: 'Day 23', title: 'Write a concise proof-of-work story', doneWhen: 'The story explains the problem, your action, the result, and one lesson in under 200 words.', alternative: 'If results are not measurable yet, describe the decision made, feedback received, and next test.' },
          { day: 'Day 28', title: `Use the evidence in one ${careerLabel} opportunity`, doneWhen: 'You tailor one application, outreach message, portfolio entry, or interview answer with the evidence.', alternative: 'If no opportunity is ready, send the work to one practitioner with a specific feedback request.' },
        ],
      },
    ],
  };
}
