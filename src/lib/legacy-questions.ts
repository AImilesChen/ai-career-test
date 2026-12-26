export type Dimension = 'interests' | 'personality' | 'values' | 'skills';
export type RiasecKey = 'realistic' | 'investigative' | 'artistic' | 'social' | 'enterprising' | 'conventional';
export type BigFiveKey = 'openness' | 'conscientiousness' | 'extraversion' | 'agreeableness' | 'emotionalStability';
export type WorkValueKey = 'stability' | 'autonomy' | 'impact' | 'compensation' | 'growth' | 'creativity';
export type SkillKey = 'communication' | 'analysis' | 'digitalFluency' | 'planning' | 'adaptability';
export type AiReadinessKey = 'learning' | 'taskIdentification' | 'outputJudgment' | 'privacy' | 'execution' | 'experimentation';

export const ALGORITHM_VERSION = 'career-fit-v1.0.0';
export const DATA_VERSION = 'question-bank-v2.0.0';

export type Scale =
  | { family: 'riasec'; key: RiasecKey; reverse?: boolean }
  | { family: 'bigFive'; key: BigFiveKey; reverse?: boolean }
  | { family: 'workValues'; key: WorkValueKey; reverse?: boolean }
  | { family: 'skills'; key: SkillKey; reverse?: boolean }
  | { family: 'aiReadiness'; key: AiReadinessKey; reverse?: boolean };

const stems = [
  'I enjoy building or repairing tangible things.', 'I like investigating why systems behave as they do.', 'I feel energized by creative, open-ended work.', 'I enjoy helping people learn or grow.', 'I am comfortable persuading others around an idea.', 'I prefer organizing details into a dependable process.', 'I stay calm when priorities change.', 'I gain energy from frequent collaboration.', 'I usually finish tasks well before a deadline.', 'I look for new approaches rather than familiar ones.',
  'I value stable expectations in my work.', 'I want room to decide how I reach an outcome.', 'Meaningful social impact matters in my career.', 'Strong earning potential matters to me.', 'I want regular opportunities to learn.', 'Creative expression matters in my work.', 'I can explain complex ideas in simple language.', 'I am confident analyzing information and patterns.', 'I learn new digital tools quickly.', 'I can plan work across several milestones.',
  'I would enjoy testing ideas through experiments.', 'I would enjoy designing a visual or written concept.', 'I would enjoy coaching someone through a challenge.', 'I would enjoy leading a project toward a goal.', 'I would enjoy maintaining accurate records.', 'I would enjoy working outdoors or with equipment.', 'I prefer reflection before group discussion.', 'I adapt my communication to different people.', 'I notice details others may miss.', 'I am curious about unfamiliar fields.',
  'I would trade some income for more autonomy.', 'I prefer visible progress over abstract recognition.', 'I want my work to benefit a community.', 'I value a clear path for professional growth.', 'I enjoy learning alongside changing technology.', 'I can identify which tasks technology may support.', 'I can judge whether an automated output makes sense.', 'I know how to protect sensitive information at work.', 'I can turn a broad goal into practical next steps.', 'I am ready to test a new career direction in a small way.',
] as const;

const scoring: Scale[][] = [
  [{ family: 'riasec', key: 'realistic' }],
  [{ family: 'riasec', key: 'investigative' }],
  [{ family: 'riasec', key: 'artistic' }],
  [{ family: 'riasec', key: 'social' }],
  [{ family: 'riasec', key: 'enterprising' }],
  [{ family: 'riasec', key: 'conventional' }],
  [{ family: 'bigFive', key: 'emotionalStability' }, { family: 'skills', key: 'adaptability' }],
  [{ family: 'bigFive', key: 'extraversion' }],
  [{ family: 'bigFive', key: 'conscientiousness' }],
  [{ family: 'bigFive', key: 'openness' }],
  [{ family: 'workValues', key: 'stability' }],
  [{ family: 'workValues', key: 'autonomy' }],
  [{ family: 'workValues', key: 'impact' }],
  [{ family: 'workValues', key: 'compensation' }],
  [{ family: 'workValues', key: 'growth' }],
  [{ family: 'workValues', key: 'creativity' }],
  [{ family: 'skills', key: 'communication' }],
  [{ family: 'skills', key: 'analysis' }],
  [{ family: 'skills', key: 'digitalFluency' }],
  [{ family: 'skills', key: 'planning' }, { family: 'bigFive', key: 'conscientiousness' }],
  [{ family: 'riasec', key: 'investigative' }],
  [{ family: 'riasec', key: 'artistic' }],
  [{ family: 'riasec', key: 'social' }],
  [{ family: 'riasec', key: 'enterprising' }],
  [{ family: 'riasec', key: 'conventional' }],
  [{ family: 'riasec', key: 'realistic' }],
  [{ family: 'bigFive', key: 'extraversion', reverse: true }],
  [{ family: 'bigFive', key: 'agreeableness' }, { family: 'skills', key: 'communication' }],
  [{ family: 'bigFive', key: 'conscientiousness' }, { family: 'skills', key: 'analysis' }],
  [{ family: 'bigFive', key: 'openness' }, { family: 'skills', key: 'adaptability' }],
  [{ family: 'workValues', key: 'autonomy' }],
  [{ family: 'workValues', key: 'stability' }],
  [{ family: 'workValues', key: 'impact' }],
  [{ family: 'workValues', key: 'growth' }],
  [{ family: 'aiReadiness', key: 'learning' }, { family: 'skills', key: 'digitalFluency' }],
  [{ family: 'aiReadiness', key: 'taskIdentification' }],
  [{ family: 'aiReadiness', key: 'outputJudgment' }, { family: 'skills', key: 'analysis' }],
  [{ family: 'aiReadiness', key: 'privacy' }],
  [{ family: 'aiReadiness', key: 'execution' }, { family: 'skills', key: 'planning' }],
  [{ family: 'aiReadiness', key: 'experimentation' }, { family: 'skills', key: 'adaptability' }],
];

function presentationDimension(scales: Scale[]): Dimension {
  const family = scales[0].family;
  if (family === 'riasec') return 'interests';
  if (family === 'bigFive') return 'personality';
  if (family === 'workValues') return 'values';
  return 'skills';
}

export const questions = stems.map((text, index) => ({
  id: index + 1,
  text,
  scales: scoring[index],
  dimension: presentationDimension(scoring[index]),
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

type ScoreMap<K extends string> = Record<K, number>;
const keys = {
  riasec: ['realistic', 'investigative', 'artistic', 'social', 'enterprising', 'conventional'] as RiasecKey[],
  bigFive: ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'emotionalStability'] as BigFiveKey[],
  workValues: ['stability', 'autonomy', 'impact', 'compensation', 'growth', 'creativity'] as WorkValueKey[],
  skills: ['communication', 'analysis', 'digitalFluency', 'planning', 'adaptability'] as SkillKey[],
  aiReadiness: ['learning', 'taskIdentification', 'outputJudgment', 'privacy', 'execution', 'experimentation'] as AiReadinessKey[],
};

function emptyMap<K extends string>(items: K[]): Record<K, number[]> {
  return Object.fromEntries(items.map((key) => [key, []])) as unknown as Record<K, number[]>;
}
function normalize(values: number[]): number {
  if (!values.length) return 0;
  return Math.round(((values.reduce((sum, value) => sum + value, 0) / values.length - 1) / 4) * 100);
}
function normalizedMap<K extends string>(input: Record<K, number[]>): ScoreMap<K> {
  return Object.fromEntries(Object.entries<number[]>(input).map(([key, values]) => [key, normalize(values)])) as ScoreMap<K>;
}
function average(values: number[]): number {
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

interface CareerProfile {
  title: string;
  riasec: Partial<ScoreMap<RiasecKey>>;
  bigFive: Partial<ScoreMap<BigFiveKey>>;
  values: Partial<ScoreMap<WorkValueKey>>;
  skills: Partial<ScoreMap<SkillKey>>;
  ai: number;
  leverage: string[];
}

const careers: CareerProfile[] = [
  { title: 'Data Analyst', riasec: { investigative: 95, conventional: 70 }, bigFive: { openness: 65, conscientiousness: 80 }, values: { growth: 75, stability: 65 }, skills: { analysis: 95, digitalFluency: 85, planning: 70 }, ai: 85, leverage: ['Use AI to accelerate data cleaning and exploratory analysis.', 'Validate automated findings against source data and business context.'] },
  { title: 'Research Analyst', riasec: { investigative: 95, artistic: 55 }, bigFive: { openness: 85, conscientiousness: 70 }, values: { growth: 85, autonomy: 65 }, skills: { analysis: 90, communication: 70 }, ai: 75, leverage: ['Use AI for literature discovery and hypothesis expansion.', 'Keep source verification and reasoning under human control.'] },
  { title: 'Product Designer', riasec: { artistic: 95, investigative: 70, social: 55 }, bigFive: { openness: 90, agreeableness: 65 }, values: { creativity: 95, autonomy: 75 }, skills: { communication: 75, analysis: 65, digitalFluency: 75 }, ai: 75, leverage: ['Generate and compare early concepts faster.', 'Use human research to validate accessibility and usability.'] },
  { title: 'UX Researcher', riasec: { investigative: 85, social: 80, artistic: 60 }, bigFive: { openness: 80, agreeableness: 80 }, values: { impact: 75, growth: 75 }, skills: { communication: 90, analysis: 85, planning: 70 }, ai: 70, leverage: ['Summarize interview themes while preserving source evidence.', 'Use AI to draft research plans, not replace participant judgment.'] },
  { title: 'Project Manager', riasec: { enterprising: 85, conventional: 80, social: 70 }, bigFive: { conscientiousness: 90, extraversion: 70 }, values: { stability: 65, growth: 70 }, skills: { planning: 95, communication: 85, adaptability: 80 }, ai: 75, leverage: ['Automate meeting summaries and risk tracking.', 'Keep stakeholder trade-offs and accountability human-led.'] },
  { title: 'Learning & Development Specialist', riasec: { social: 95, artistic: 65 }, bigFive: { agreeableness: 85, openness: 70 }, values: { impact: 90, growth: 90 }, skills: { communication: 90, planning: 70 }, ai: 65, leverage: ['Create adaptive practice materials and learning outlines.', 'Review content for accuracy, inclusion, and learner context.'] },
  { title: 'Operations Analyst', riasec: { conventional: 90, investigative: 80, enterprising: 60 }, bigFive: { conscientiousness: 90, emotionalStability: 70 }, values: { stability: 75, growth: 65 }, skills: { analysis: 85, planning: 90, digitalFluency: 75 }, ai: 80, leverage: ['Identify repeatable workflows suitable for automation.', 'Monitor exceptions and process quality after automation.'] },
  { title: 'AI Enablement Coordinator', riasec: { social: 75, investigative: 75, enterprising: 70 }, bigFive: { openness: 90, conscientiousness: 70 }, values: { growth: 95, impact: 70 }, skills: { digitalFluency: 90, communication: 85, adaptability: 90 }, ai: 95, leverage: ['Translate team needs into safe AI workflows.', 'Train colleagues to verify outputs and protect sensitive data.'] },
  { title: 'Community Program Manager', riasec: { social: 95, enterprising: 75 }, bigFive: { agreeableness: 85, extraversion: 75 }, values: { impact: 95, autonomy: 65 }, skills: { communication: 90, planning: 80, adaptability: 75 }, ai: 60, leverage: ['Draft outreach and synthesize community feedback.', 'Preserve consent, trust, and local context in decisions.'] },
  { title: 'Sustainability Coordinator', riasec: { realistic: 70, investigative: 75, social: 65 }, bigFive: { openness: 75, conscientiousness: 75 }, values: { impact: 95, stability: 60 }, skills: { analysis: 75, planning: 80, communication: 70 }, ai: 65, leverage: ['Track sustainability indicators and reporting evidence.', 'Verify calculations and regulatory claims before publication.'] },
];

function profileSimilarity(user: Record<string, number>, target: Record<string, number | undefined>): number {
  const entries = Object.entries(target).filter((entry): entry is [string, number] => typeof entry[1] === 'number');
  return average(entries.map(([key, value]) => 100 - Math.abs((user[key] ?? 50) - value)));
}

export interface CareerMatch {
  title: string;
  matchScore: number;
  interestFit: number;
  personalityFit: number;
  valuesFit: number;
  skillsFit: number;
  aiLeverageScore: number;
  skillGaps: string[];
  aiLeverage: string[];
}

export interface ScoringResult {
  algorithmVersion: string;
  dataVersion: string;
  riasec: ScoreMap<RiasecKey>;
  bigFive: ScoreMap<BigFiveKey>;
  workValues: ScoreMap<WorkValueKey>;
  skills: ScoreMap<SkillKey>;
  aiReadiness: ScoreMap<AiReadinessKey> & { overall: number };
  totals: Record<Dimension, number>;
  strongest: Dimension;
  matches: string[];
  careerMatches: CareerMatch[];
  roadmap: { day30: string[]; day60: string[]; day90: string[] };
}

export function score(input: Record<number | string, number>): ScoringResult {
  const validation = validateCompleteAnswers(input);
  if (!validation.valid) throw new Error(`Invalid assessment answers: ${validation.errors.join('; ')}`);
  const buckets = {
    riasec: emptyMap(keys.riasec), bigFive: emptyMap(keys.bigFive), workValues: emptyMap(keys.workValues),
    skills: emptyMap(keys.skills), aiReadiness: emptyMap(keys.aiReadiness),
  };
  for (const question of questions) {
    for (const scale of question.scales) {
      const raw = validation.answers[question.id];
      const value = scale.reverse ? 6 - raw : raw;
      switch (scale.family) {
        case 'riasec': buckets.riasec[scale.key].push(value); break;
        case 'bigFive': buckets.bigFive[scale.key].push(value); break;
        case 'workValues': buckets.workValues[scale.key].push(value); break;
        case 'skills': buckets.skills[scale.key].push(value); break;
        case 'aiReadiness': buckets.aiReadiness[scale.key].push(value); break;
      }
    }
  }
  const riasec = normalizedMap(buckets.riasec);
  const bigFive = normalizedMap(buckets.bigFive);
  const workValues = normalizedMap(buckets.workValues);
  const skills = normalizedMap(buckets.skills);
  const aiDimensions = normalizedMap(buckets.aiReadiness);
  const aiOverall = average(Object.values(aiDimensions));
  const careerMatches = careers.map((career): CareerMatch => {
    const interestFit = profileSimilarity(riasec, career.riasec);
    const personalityFit = profileSimilarity(bigFive, career.bigFive);
    const valuesFit = profileSimilarity(workValues, career.values);
    const skillsFit = profileSimilarity(skills, career.skills);
    const aiLeverageScore = 100 - Math.abs(aiOverall - career.ai);
    const matchScore = Math.round(interestFit * 0.35 + personalityFit * 0.2 + valuesFit * 0.2 + skillsFit * 0.15 + aiLeverageScore * 0.1);
    const gaps = Object.entries(career.skills)
      .map(([key, target]) => ({ key, gap: (target ?? 0) - skills[key as SkillKey] }))
      .filter(({ gap }) => gap > 10).sort((a, b) => b.gap - a.gap).slice(0, 3)
      .map(({ key }) => `Build evidence of ${key.replace(/([A-Z])/g, ' $1').toLowerCase()}.`);
    return { title: career.title, matchScore, interestFit, personalityFit, valuesFit, skillsFit, aiLeverageScore, skillGaps: gaps.length ? gaps : ['Deepen role-specific evidence through a small real-world project.'], aiLeverage: career.leverage };
  }).sort((a, b) => b.matchScore - a.matchScore || a.title.localeCompare(b.title)).slice(0, 5);
  const totals: Record<Dimension, number> = {
    interests: average(Object.values(riasec)), personality: average(Object.values(bigFive)),
    values: average(Object.values(workValues)), skills: average([...Object.values(skills), aiOverall]),
  };
  const strongest = (Object.entries(totals) as [Dimension, number][]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  const top = careerMatches[0];
  const primaryGap = top.skillGaps[0];
  return {
    algorithmVersion: ALGORITHM_VERSION, dataVersion: DATA_VERSION, riasec, bigFive, workValues, skills,
    aiReadiness: { ...aiDimensions, overall: aiOverall }, totals, strongest,
    matches: careerMatches.map((match) => match.title), careerMatches,
    roadmap: {
      day30: [`Validate the ${top.title} direction with five real job descriptions.`, primaryGap, 'Complete one low-risk role experiment.'],
      day60: ['Create one portfolio artifact that demonstrates the target skill.', 'Speak with two people doing similar work.', 'Practice one responsible AI workflow relevant to the role.'],
      day90: ['Update resume positioning around demonstrated evidence.', 'Prepare three interview stories using the STAR structure.', 'Apply to a focused set of roles and review feedback weekly.'],
    },
  };
}
