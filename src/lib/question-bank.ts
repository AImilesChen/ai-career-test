export type Dimension = 'interests' | 'personality' | 'values' | 'skills';
export type RiasecKey = 'realistic' | 'investigative' | 'artistic' | 'social' | 'enterprising' | 'conventional';
export type BigFiveKey = 'openness' | 'conscientiousness' | 'extraversion' | 'agreeableness' | 'emotionalStability';
export type WorkValueKey = 'stability' | 'autonomy' | 'impact' | 'compensation' | 'growth' | 'creativity';
export type SkillKey = 'communication' | 'analysis' | 'digitalFluency' | 'planning' | 'adaptability';
export type AiReadinessKey = 'learning' | 'taskIdentification' | 'outputJudgment' | 'privacy' | 'execution' | 'experimentation';

export const ALGORITHM_VERSION = 'career-fit-v2.0.0';
export const DATA_VERSION = 'question-bank-v3.0.0';

export type Scale =
  | { family: 'riasec'; key: RiasecKey; reverse?: boolean }
  | { family: 'bigFive'; key: BigFiveKey; reverse?: boolean }
  | { family: 'workValues'; key: WorkValueKey; reverse?: boolean }
  | { family: 'skills'; key: SkillKey; reverse?: boolean }
  | { family: 'aiReadiness'; key: AiReadinessKey; reverse?: boolean };

// Each item has one scoring destination. ORVIS numbers refer to the source,
// not to its original subscales. These five style prompts are single indicators.
type Item = Scale & { text: string; source: string };
function interest(key: RiasecKey, sourceId: number, text: string): Item {
  return { family: 'riasec', key, text, source: 'IPIP ORVIS ' + sourceId };
}
function style(key: BigFiveKey, text: string): Item {
  return { family: 'bigFive', key, text, source: 'IPIP Big-Five Factor Markers' };
}
function local(scale: Scale, text: string): Item {
  return { ...scale, text, source: 'AI Career Test' };
}

const items: Item[] = [
  interest('artistic', 85, 'I would enjoy designing a web page.'),
  interest('investigative', 61, 'I enjoy solving complex puzzles.'),
  interest('realistic', 70, 'I would enjoy fixing a car that has stopped working.'),
  interest('social', 3, 'I enjoy helping someone learn a new idea.'),
  interest('enterprising', 9, 'I would enjoy leading a team on a project.'),
  interest('conventional', 90, 'I enjoy keeping detailed records.'),
  style('emotionalStability', 'I feel relaxed most of the time.'),
  style('extraversion', 'I often start conversations.'),
  style('conscientiousness', 'I pay attention to details.'),
  style('openness', 'I have a vivid imagination.'),
  local({ family: 'workValues', key: 'stability' }, 'I value predictable working hours.'),
  local({ family: 'workValues', key: 'autonomy' }, 'I value choosing how to carry out my work.'),
  local({ family: 'workValues', key: 'impact' }, 'I want my work to benefit a community.'),
  local({ family: 'workValues', key: 'compensation' }, 'Strong earning potential matters to me.'),
  local({ family: 'workValues', key: 'growth' }, 'I want regular opportunities to learn new skills.'),
  local({ family: 'workValues', key: 'creativity' }, 'I want room to create original work.'),
  local({ family: 'skills', key: 'communication' }, 'I can explain complex ideas in simple language.'),
  local({ family: 'skills', key: 'analysis' }, 'I can check whether the evidence supports a conclusion.'),
  local({ family: 'skills', key: 'digitalFluency' }, 'I can write a simple script to automate a task.'),
  local({ family: 'skills', key: 'planning' }, 'I can break a large project into smaller milestones.'),
  local({ family: 'riasec', key: 'investigative' }, 'I would enjoy testing ideas through experiments.'),
  interest('artistic', 28, 'I would enjoy writing a short story.'),
  interest('social', 11, 'I would enjoy caring for people who are ill.'),
  interest('enterprising', 65, 'I enjoy persuading others to consider a different view.'),
  interest('conventional', 82, 'I would enjoy keeping track of supplies in a store.'),
  interest('realistic', 38, 'I would enjoy growing plants.'),
  style('agreeableness', 'I sympathize with how other people feel.'),
  local({ family: 'skills', key: 'adaptability' }, 'I can apply a new method when a familiar one stops working.'),
  interest('artistic', 92, 'I would enjoy drawing illustrations.'),
  interest('social', 88, 'I would enjoy helping someone choose a career.'),
  interest('realistic', 54, 'I would enjoy making furniture out of wood.'),
  interest('conventional', 18, 'I would enjoy preparing a budget.'),
  interest('investigative', 77, 'I would enjoy analyzing survey data to answer a question.'),
  interest('enterprising', 49, 'I would enjoy planning an advertising campaign.'),
  local({ family: 'aiReadiness', key: 'learning' }, 'I am interested in learning how to use AI tools.'),
  local({ family: 'aiReadiness', key: 'taskIdentification' }, 'I can identify a repetitive task that AI could help with.'),
  local({ family: 'aiReadiness', key: 'outputJudgment' }, 'I can check an AI summary against its original source.'),
  local({ family: 'aiReadiness', key: 'privacy' }, 'I know what information to leave out of an AI prompt for privacy.'),
  local({ family: 'aiReadiness', key: 'execution' }, 'I can give an AI tool clear instructions for drafting an outline.'),
  local({ family: 'aiReadiness', key: 'experimentation' }, 'I would try different AI prompts to compare their results.'),
];

function presentationDimension(scales: Scale[]): Dimension {
  const family = scales[0].family;
  if (family === 'riasec') return 'interests';
  if (family === 'bigFive') return 'personality';
  if (family === 'workValues') return 'values';
  return 'skills';
}

export const questions = items.map(({ text, source, ...scale }, index) => ({
  id: index + 1,
  text, source,
  scales: [scale],
  dimension: presentationDimension([scale]),
}));
export const choices = [
  { label: 'Not like me', value: 1 }, { label: 'A little like me', value: 2 },
  { label: 'Somewhat like me', value: 3 }, { label: 'Mostly like me', value: 4 },
  { label: 'Very much like me', value: 5 },
];

export type AnswerValidation = { valid: true; answers: Record<number, number> } | { valid: false; errors: string[] };

export function validateCompleteAnswers(input: unknown): AnswerValidation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { valid: false, errors: ['answers must be an object'] };
  const entries = Object.entries(input as Record<string, unknown>);
  const expected = new Set(questions.map((question) => String(question.id)));
  const errors: string[] = [];
  if (entries.length !== questions.length) errors.push(`exactly ${questions.length} answers are required`);
  for (const [key, value] of entries) {
    if (!expected.has(key)) errors.push(`unknown question: ${key}`);
    if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 5) errors.push(`answer ${key} must be an integer from 1 to 5`);
  }
  for (const id of expected) if (!Object.prototype.hasOwnProperty.call(input, id)) errors.push(`missing question: ${id}`);
  if (errors.length) return { valid: false, errors: [...new Set(errors)] };
  return { valid: true, answers: Object.fromEntries(entries.map(([key, value]) => [Number(key), value as number])) };
}
