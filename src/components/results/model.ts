import type { AssessmentResult } from '@/lib/api';
import type { CareerMatch, RiasecKey } from '@/lib/questions';
import type { IconName } from './Icon';
import examples from './role-examples.json';

const fields: Record<string, [IconName, string]> = {
  '11': ['UserGroup', 'setting priorities for a team'],
  '13': ['Banknotes', 'weighing costs and risks'],
  '15': ['CodeBracket', 'checking how a solution handles unexpected inputs'],
  '17': ['Cog6Tooth', 'testing a design against real constraints'],
  '19': ['Beaker', 'checking whether the evidence supports a conclusion'],
  '21': ['Heart', 'understanding what support a person needs'],
  '23': ['Scale', 'checking details against rules'],
  '25': ['AcademicCap', 'adapting an explanation for different learners'],
  '27': ['PaintBrush', 'revising a creative idea in response to feedback'],
  '29': ['Heart', 'making careful decisions about patient needs'],
  '31': ['HandRaised', 'supporting patients through routine tasks'],
  '33': ['ShieldCheck', 'assessing risks under pressure'],
  '35': ['Fire', 'keeping service consistent during busy hours'],
  '37': ['HomeModern', 'maintaining a space to a consistent standard'],
  '39': ['HandRaised', 'adjusting a service to individual needs'],
  '41': ['ShoppingBag', 'finding out what a customer actually needs'],
  '43': ['ClipboardDocumentCheck', 'keeping records accurate as requests change'],
  '45': ['Sun', 'planning work around changing outdoor conditions'],
  '47': ['WrenchScrewdriver', 'working from plans and checking measurements'],
  '49': ['WrenchScrewdriver', 'tracking down the cause of a fault'],
  '51': ['Cog6Tooth', 'checking quality during repetitive work'],
  '53': ['Truck', 'coordinating movement and timing'],
};
const legacy: Record<string, string> = {
  'Data Analyst': 'Check datasets and explain patterns to a team.',
  'Research Analyst': 'Compare sources and summarize evidence for a decision.',
  'Product Designer': 'Sketch alternatives, test prototypes and refine a product.',
  'UX Researcher': 'Observe how people use a product and identify common difficulties.',
  'Project Manager': 'Coordinate deadlines, dependencies and decisions across a team.',
  'Learning & Development Specialist': 'Design training and check what learners can apply.',
  'Operations Analyst': 'Study a workflow and identify where time or materials are lost.',
  'AI Enablement Coordinator': 'Evaluate tools and help colleagues adopt them responsibly.',
  'Community Program Manager': 'Plan programs with community partners and evaluate participation.',
  'Sustainability Coordinator': 'Track the impact of projects and recommend improvements.',
};
export const interests: RiasecKey[] = [
  'investigative',
  'artistic',
  'social',
  'enterprising',
  'conventional',
  'realistic',
];
const themes: Record<RiasecKey, string> = {
  investigative: 'investigating questions',
  conventional: 'organizing information',
  realistic: 'working with tools and materials',
  artistic: 'creating original work',
  social: 'helping people learn or grow',
  enterprising: 'leading and persuading others',
};
const label: Record<RiasecKey, string> = {
  investigative: 'The Investigator',
  conventional: 'The Organizer',
  realistic: 'The Practical Builder',
  artistic: 'The Creator',
  social: 'The Helper',
  enterprising: 'The Initiator',
};
export const valid = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (s: string) => s.split(/(?<=\.)\s+/)[0];
const style = {
  openness: 'imagining new possibilities',
  conscientiousness: 'paying attention to detail',
  extraversion: 'starting conversations',
  agreeableness: 'understanding other people’s feelings',
  emotionalStability: 'staying calm under pressure',
};
const priorities = {
  impact: 'community impact',
  autonomy: 'choosing how you work',
  stability: 'predictable hours',
  compensation: 'earning potential',
  growth: 'opportunities to learn',
  creativity: 'room to create',
};
const strengths = {
  analysis: 'checking evidence',
  communication: 'explaining complex ideas',
  digitalFluency: 'writing simple scripts',
  planning: 'planning milestones',
  adaptability: 'trying new methods',
};
function leading(values: Record<string, number> | undefined, phrases: Record<string, string>) {
  const entries = Object.keys(phrases)
    .filter((k) => valid(values?.[k]) && values![k] >= 75)
    .sort((a, b) => values![b] - values![a]);
  return entries
    .slice(0, 2)
    .map((k) => phrases[k])
    .join(' and ');
}
type SavedRole = Pick<CareerMatch, 'title'> & Partial<CareerMatch>;
export function resultsModel(data: AssessmentResult) {
  const s = data.scoring,
    limited = s?.responseQuality === 'limited',
    modern = !!s?.catalogVersion;
  const latest = s?.catalogVersion === 'onet-us-31.1-r1' && data.algorithmVersion === 'career-fit-v2.0.0';
  const unit = modern ? '/100' : '%';
  const dims = s?.riasec;
  const sorted = interests.every((k) => valid(dims?.[k]))
    ? [...interests].sort((a, b) => dims[b] - dims[a])
    : [];
  const top = sorted[0],
    second = sorted[1];
  const distinct = top && !limited && dims[top] >= 50 && dims[top] - dims[sorted[5]] >= 25;
  const dual = distinct && dims[second] >= 50 && dims[second] > dims[sorted[2]];
  const pattern = dual && [top, second].includes('investigative') && [top, second].includes('conventional');
  const signals = distinct
    ? dual
      ? themes[top] + ' and ' + themes[second]
      : dims[top] > dims[second]
        ? themes[top]
        : ''
    : '';
  const profile = pattern ? 'The Pattern Finder' : signals ? label[top] : 'Your interest profile';
  const work = leading(s?.bigFive, style),
    values = leading(s?.workValues, priorities),
    skills = leading(s?.skills, strengths);
  const traits = [
    [
      'AdjustmentsHorizontal',
      'Work style',
      work
        ? 'Your answers point to ' + work + '.'
        : 'Consider whether you prefer a set routine or room to change your approach.',
    ],
    [
      'Heart',
      'What matters to you',
      values
        ? 'You value ' + values + '. Ask how that shows up in an ordinary week.'
        : 'Which would matter more in a new role, flexibility or predictability?',
    ],
    [
      'ChartBarSquare',
      'Self-rated strengths',
      skills
        ? 'You reported confidence in ' + skills + '.'
        : 'Which tasks have you completed comfortably on your own?',
    ],
  ] as const;
  const saved: SavedRole[] = s?.careerMatches?.length
    ? s.careerMatches
    : (data.matches || []).map((title) => ({ title }));
  const roles = saved
    .filter((m) => m?.title)
    .map((m) => {
      const code = m.occupationCode || '';
      const example = Object.hasOwn(examples, code) ? examples[code as keyof typeof examples] : undefined;
      const [icon, task] = fields[code.slice(0, 2)] || [
        'Briefcase',
        'doing the recurring tasks in this role',
      ];
      const metrics = limited
        ? []
        : (
            [
              ['Interests', m.interestFit],
              ['Work style', m.personalityFit],
              ['Skills', m.skillsFit],
              ...(!modern
                ? [
                    ['Values', m.valuesFit],
                    ['AI leverage', m.aiLeverageScore],
                  ]
                : []),
            ] as [string, number | undefined][]
          ).filter((e): e is [string, number] => valid(e[1]));
      const strongest = [...metrics].sort((a, b) => b[1] - a[1])[0];
      const score = !limited && valid(m.matchScore) ? m.matchScore : null;
      const description = m.description || (Object.hasOwn(legacy, m.title) ? legacy[m.title] : '');
      const daily =
        example?.day ||
        description ||
        'Compare two job descriptions for ' +
          m.title +
          '. Look for tasks that appear in both, then check how each team defines the role.';
      const focus =
        example?.task || short(description) || 'Look for recurring responsibilities in two job postings.';
      const reason = limited
        ? 'These examples are unranked. Use the tasks to explore what you enjoy.'
        : m.reason ||
          (strongest
            ? 'Your highest saved fit for this role is ' + strongest[0].toLowerCase() + '.'
            : 'This direction was included in your original result. Individual fit scores were not saved.');
      const fit = limited
        ? focus
        : reason.replace(', a feature of this role.', '.') + ' ' + (example?.fit || focus);
      return {
        title: m.title,
        score,
        metrics,
        icon,
        art: example ? '/report-art/' + code + '.jpg' : null,
        fit,
        daily,
        focus,
        exercise:
          example?.try ||
          m.activity ||
          'Find a posting for ' +
            m.title +
            '. Pick one recurring task and write down how you would start it.',
        check: example?.check || 'How much time would you want to spend ' + task + '?',
        choose: example?.choose || 'You would like to spend time ' + task + '.',
        question: example?.line || 'What would you spend time on?',
        test: example?.test || 'Look for an example of ' + task + '.',
        filter: description
          ? 'Check how often the employer expects you to do this work and which skills you need on day one.'
          : 'Ask which tasks take up most of a typical week.',
      };
    });
  const tied = roles.length > 1 && roles[0].score !== null && roles[0].score === roles[1].score;
  const intro = limited
    ? 'Your answers did not point to one clear preference. The examples below are unranked. Compare the daily work to see what interests you.'
    : !modern
      ? 'These are your saved results. The original order and available scores have been preserved.'
      : (signals ? 'Your answers point to ' + signals + '. ' : '') +
        (tied
          ? 'Your first two matches have equal rounded scores. Compare their daily work.'
          : roles.length
            ? 'Start by exploring ' + roles[0].title + '.'
            : '');
  const bio = pattern
    ? 'You may enjoy tracing a surprising result back to its source, then making sense of it for someone else.'
    : signals
      ? 'You showed interest in ' +
        signals +
        '. Look for those activities in job descriptions and ask how often you would do them.'
      : 'Explore the kinds of work you enjoy. These scores describe interests, not ability or experience.';
  return { roles, limited, modern, latest, unit, profile, signals, traits, sorted, dims, intro, bio };
}
export type Model = ReturnType<typeof resultsModel>;
export type Role = Model['roles'][number];
