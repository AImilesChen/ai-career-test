import occupations from './occupation-index.json';
import { ALGORITHM_VERSION, DATA_VERSION, questions, validateCompleteAnswers } from './question-bank';
import type { Dimension, RiasecKey, BigFiveKey, WorkValueKey, SkillKey, AiReadinessKey } from './question-bank';
export * from './question-bank';

export const CATALOG_VERSION = 'onet-us-31.1-r1';
export const MATCH_WEIGHTS = { interest: 65, style: 20, skills: 15 } as const;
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

export interface CareerMatch {
  title: string;
  matchScore?: number;
  interestFit?: number;
  personalityFit?: number;
  occupationCode?: string;
  description?: string;
  reason?: string;
  activity?: string;
  valuesFit?: number;
  skillsFit?: number;
  aiLeverageScore?: number;
  skillGaps: string[];
  aiLeverage: string[];
}

export interface ScoringResult {
  catalogVersion?: string;
  responseQuality?: 'limited' | 'differentiated';
  valueChecks?: string[];
  aiSuggestion?: string;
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

  const interests = keys.riasec.map(k => riasec[k]);
  const style = keys.bigFive.map(k => bigFive[k]);
  const abilities = keys.skills.map(k => skills[k]);
  const spread = Math.max(...interests) - Math.min(...interests);
  const limited = spread < 25 || Math.max(...interests) < 50;
  const valueChecks = keys.workValues
    .filter(key => workValues[key] >= 75)
    .sort((a, b) => workValues[b] - workValues[a])
    .map(key => checks[key]);
  const aiSuggestion = aiDimensions.privacy < 75
    ? 'Practice with fictional examples. Check what data your workplace permits before using an AI tool.'
    : aiDimensions.outputJudgment < 75
      ? 'Compare an AI summary of a public job posting with the original. Mark any missing requirements.'
      : aiOverall >= 75
        ? 'Try two prompts on a public job posting. Compare the results with the original before relying on them.'
        : 'Try drafting a task checklist from a public job posting, then verify each step yourself.';
  const selected = limited
    ? exploration
    : rankedMatches(interests, style, abilities);
  const careerMatches: CareerMatch[] = selected.map(({ role, scores }) => {
    const focus = bestIndex(role.interests.map((v,i) => limited ? v : v * interests[i]));
    const skill = bestIndex(role.skills.map((v,i) => v - abilities[i]));
    const gap = role.skills[skill] > abilities[skill] + 15
      ? 'Try a beginner exercise in ' + skillNames[skill] + ' before judging the fit.'
      : 'Ask a practitioner for an example of ' + skillNames[bestIndex(role.skills)] + ' in a typical week.';
    return {
      title: role.title, occupationCode: role.code, description: role.summary, ...scores,
      reason: limited ? 'One example to explore. Compare the daily tasks with what you enjoy.'
        : 'Your answers suggest you enjoy ' + themes[focus] + ', a feature of this role.',
      activity: role.code === '19-3022.00' ? 'Ask three people the same neutral question. Group their replies and note what your sample leaves out.'
        : activities[bestIndex(role.interests)],
      skillGaps: [gap], aiLeverage: [aiSuggestion],
    };
  });
  const totals: Record<Dimension, number> = {
    interests: average(interests), personality: average(style),
    values: average(Object.values(workValues)), skills: average(abilities),
  };
  const strongest = (Object.keys(totals) as Dimension[]).sort((a,b) => totals[b] - totals[a])[0];
  const top = careerMatches[0];
  return {
    algorithmVersion: ALGORITHM_VERSION, dataVersion: DATA_VERSION, catalogVersion: CATALOG_VERSION,
    responseQuality: limited ? 'limited' : 'differentiated', valueChecks, aiSuggestion,
    riasec, bigFive, workValues, skills, aiReadiness: { ...aiDimensions, overall: aiOverall }, totals, strongest,
    matches: careerMatches.map(match => match.title), careerMatches,
    roadmap: {
      day30: [limited ? 'Review the interest items before narrowing your options.' : 'Compare five local postings for ' + top.title + '.', top.activity!, ...valueChecks],
      day60: [top.skillGaps[0], aiSuggestion],
      day90: ['Ask a practitioner about entry requirements and compare two paths before committing to training.'],
    },
  };
}

const themes = ['hands-on work','investigating questions','creative work','helping people','leading or persuading','organizing information'];
const skillNames = ['explaining ideas', 'evaluating evidence', 'basic programming', 'planning time', 'learning new methods'];
const activities = [
  'Find a demonstration of a routine task in this role. Sketch the tools and the order of steps, then ask what training is required.',
  'Find a question someone in this field investigates. List two possible explanations and the evidence that would distinguish them.',
  'Choose a typical project brief in this field. Sketch two alternatives and ask someone to compare them.',
  'Ask someone about a task they find confusing. Explain one step, then check what helped.',
  'Write a one-minute pitch for a small project in this field. Ask a friend to challenge one assumption.',
  'Take five example records from this field. Organize them into a table and write a rule for spotting an error.',
];
const checks: Record<WorkValueKey,string> = {
  stability: 'Check shift patterns, overtime and how far ahead schedules are published.',
  autonomy: 'Ask which decisions people in this role can make independently.',
  impact: 'Identify who benefits from the work and how the team measures that impact.',
  compensation: 'Compare posted pay ranges for this role in your region at the same experience level.',
  growth: 'Ask what training and mentoring are available in the first year.',
  creativity: 'Ask for an example of an original idea that the team put into practice.',
};
function bestIndex(values: number[]) { return values.indexOf(Math.max(...values)); }

// A flat profile cannot support a personalized ranking. Show different fields
// without scores, with explicit copy in the result view and the report prompt.
const exploration = ['47-2031.00','19-3022.00','27-1024.00','29-1141.00','11-2022.00']
  .map(code => ({ role: occupations.find(r => r.code === code)!, scores: {} }));

function similarity(a: number[], b: number[]) {
  const distance = a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0);
  return 100 - Math.sqrt(distance / a.length);
}
function centered(values: number[]) {
  const mean = values.reduce((a,b) => a+b,0) / values.length;
  const offsets = values.map(x => x - mean);
  const length = Math.hypot(...offsets);
  return offsets.map(x => length ? x / length : 0);
}

function rankedMatches(interests: number[], style: number[], skills: number[]) {
  const direction = centered(interests);
  const ranked = occupations.map(role => {
    const correlation = centered(role.interests).reduce((sum,x,i) => sum + x * direction[i], 0);
    const interestFit = 0.6 * similarity(interests, role.interests) + 0.4 * (50 + 50 * correlation);
    const personalityFit = similarity(style, role.style);
    const skillsFit = similarity(skills, role.skills);
    const raw = (MATCH_WEIGHTS.interest * interestFit + MATCH_WEIGHTS.style * personalityFit + MATCH_WEIGHTS.skills * skillsFit) / 100;
    const scores = {
      matchScore: Math.round(raw), interestFit: Math.round(interestFit),
      personalityFit: Math.round(personalityFit), skillsFit: Math.round(skillsFit),
    };
    return { role, scores, raw };
  }).sort((a,b) => b.raw - a.raw || a.role.code.localeCompare(b.role.code));
  // Limit near-identical specializations without ever promoting a lower
  // scoring candidate ahead of the highest scoring occupation.
  const families = new Map<string,number>();
  const selected: typeof ranked = [];
  for (const candidate of ranked) {
    const family = candidate.role.code.slice(0,5);
    const count = families.get(family) ?? 0;
    if (count >= 2) continue;
    families.set(family, count + 1);
    selected.push(candidate);
    if (selected.length === 5) break;
  }
  return selected;
}
