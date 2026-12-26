import occupations from '../occupation-index.json';
import { canonicalCareerId } from './provider-safety';
import type { anonymousAssessmentData } from './reports';

type Snapshot = ReturnType<typeof anonymousAssessmentData>;
type Scores = Record<string, number>;
export const interestNames = ['Hands-on work', 'Investigation', 'Creative expression', 'Helping people', 'Influence', 'Organizing information'];
const legacy = [
  ['Data Analyst', 'Clean and compare data, check definitions and explain patterns that inform decisions.'],
  ['Research Analyst', 'Frame research questions, compare sources and summarize what the evidence supports.'],
  ['Product Designer', 'Turn user needs into product flows and prototypes and refine them through feedback.'],
  ['UX Researcher', 'Study how people use products and explain what their behavior suggests for design.'],
  ['Project Manager', 'Coordinate scope, dependencies and delivery while resolving competing priorities.'],
  ['Learning & Development Specialist', 'Identify learning needs, design instruction and evaluate its usefulness.'],
  ['Operations Analyst', 'Study processes, measure bottlenecks and compare changes to daily operations.'],
  ['AI Enablement Coordinator', 'Help teams evaluate AI tools, document workflows and check output quality.'],
  ['Community Program Manager', 'Plan services, coordinate partners and assess how a program meets community needs.'],
  ['Sustainability Coordinator', 'Coordinate environmental initiatives, monitor indicators and document progress.'],
];
const catalog = new Map(occupations.map(row => [canonicalCareerId(row.title)!, row]));
const oldCatalog = new Map(legacy.map(([title, summary]) => [canonicalCareerId(title)!, { title, summary }]));
export type ReportRole = {
  id: string; title: string; summary: string; code?: string; themes: string[]; scores: Scores;
};

export function reportContext(snapshot: Snapshot) {
  const { scoring, legacySummary } = snapshot;
  const modern = snapshot.algorithmVersion === 'career-fit-v2.0.0';
  const limited = scoring.responseQuality === 'limited';
  const { careerMatches, riasec, bigFive, workValues, skills, aiReadiness } = scoring;
  const matches = new Map(careerMatches.map(match => [match.careerId, match]));
  const ids = Array.from(new Set(matches.size < legacySummary.careerIds.length
    ? [...legacySummary.careerIds, ...matches.keys()] : [...matches.keys(), ...legacySummary.careerIds])).slice(0, 5);
  const roles = ids.map((id): ReportRole => {
    const row = catalog.get(id);
    const facts = row ?? oldCatalog.get(id);
    if (!facts) throw Error('report_unknown_occupation');
    const scores: Scores = {};
    const match = matches.get(id);
    if (match && !limited) {
      for (const key of ['matchScore','interestFit','personalityFit','skillsFit', ...(!modern ? ['valuesFit','aiLeverageScore'] : [])]) {
        const value = Reflect.get(match, key);
        if (typeof value === 'number') scores[key] = value;
      }
    }
    const themes = row ? interestNames.map((name,i) => ({ name, level: row.interests[i] }))
      .sort((a,b) => b.level - a.level).slice(0,2).map(x => x.name) : [];
    return { id, title: facts.title, summary: facts.summary, code: row?.code, scores, themes };
  });
  if (!roles.length || (modern && (roles.length !== 5 || roles.some(r => !r.code)))) throw Error('report_incomplete_occupations');
  const totals = { ...legacySummary.totals, ...scoring.totals };
  const sparse = !Object.keys(riasec).length;
  return { modern, limited, sparse, roles, profile: { riasec, bigFive, workValues, skills, aiReadiness, totals } };
}
export type ReportContext = ReturnType<typeof reportContext>;

// Related work is a comparison between occupations only. Never rescore a person's answers.
const comparisons = new Map([
  ['19-3022.00', ['19-4061.00','13-1161.00']],
  ['15-2031.00', ['13-2099.01','13-1111.00']],
  ['15-2051.01', ['15-1243.00','15-1254.00']],
  ['19-3011.00', ['19-3094.00','19-3051.00']],
  ['33-3021.06', ['33-3021.00','33-3021.02']],
]);
export function relatedWork(context: ReportContext) {
  const used = new Set(context.roles.map(r => r.code));
  return context.roles.map(role => {
    const source = catalog.get(role.id);
    if (!context.modern || !source || context.limited) return [];
    const pair = comparisons.get(source.code);
    const choices = occupations.filter(r => !used.has(r.code) && (pair
      ? pair.includes(r.code) : r.code.slice(0,5) === source.code.slice(0,5)))
      .map(row => ({
        row, distance: row.interests.reduce((sum,v,i) => sum + (v - source.interests[i]) ** 2, 0),
      }))
      .filter(candidate => pair || candidate.distance <= 6 * 20 ** 2)
      .sort((a,b) => a.distance - b.distance || a.row.code.localeCompare(b.row.code)).slice(0,2);
    if (choices.length < 2) return [];
    return choices.map(({row}) => {
      used.add(row.code);
      const changes = row.interests.map((n,i) => ({ delta: n-source.interests[i], name: interestNames[i] }));
      const shift = changes.sort((a,b) => Math.abs(b.delta)-Math.abs(a.delta))[0];
      return { ...row, shift };
    });
  });
}

// V3's six role questions plus V4's decision, skill and development sections.
// The keys are shared by request, validation and print layout.
export const roleFields = {
  work: 'Explain one concrete decision, who uses the output and how the work varies by employer. Go beyond the supplied summary.',
  evidence: 'Connect two available signals to distinct daily tasks and name an untested preference.',
  friction: 'Name a recurring cost or trade-off and the condition under which it matters.',
  filter: 'Give specific wording to look for in postings and a question that distinguishes two versions of this job.',
  readiness: 'Identify an entry skill and what credible evidence of that skill would look like. Never assume experience.',
  trajectory: 'Describe two possible directions for growth and what would favor each.',
};
export const profileFields = {
  decision: 'Open with a practical direction and a concrete reason to reconsider it. For exploration describe contrasting kinds of work neutrally.',
  pattern: 'Interpret how the interest signals combine. Distinguish curiosity about a subject from enjoyment of its daily tasks.',
  tension: 'Explain one tension or uncertainty in these interests and a decision it affects.',
  environment: 'Connect work style to helpful working conditions and a likely trade-off.',
  boundaries: 'Describe what to check about pace, autonomy or collaboration in a job description.',
  values: 'Explain a plausible trade-off among stated work values. Use questions when the evidence is thin.',
  priorities: 'Compare two job conditions and say what evidence would make one more appealing.',
  strengths: 'Show how a combination of self-rated skills could be useful, with a concrete work example.',
  development: 'Identify a high-value skill to develop and a concrete way to recognize progress.',
  choice: 'Contrast similar directions by the problem solved and output delivered. Give a conditional choice rule.',
  alternative: 'Cover the remaining options with their distinct trade-offs and explain what could change the decision.',
  tie: 'Name one decisive difference to check when two options seem equally attractive.',
  learning: 'Explain what to learn first, what can wait and why, in relation to the actual work.',
  ai: 'Briefly cover where automation may help and where human verification matters in these occupations. No AI tutorials.',
  resume: 'Give a role-specific resume theme and an interview question that could establish relevant experience without inventing it.',
  near: 'Optional first 30 days. Describe what detail would narrow the field with no special access needed.',
  middle: 'By 60 days. Identify a capability worth investigating and a sign it matters in real openings.',
  later: 'By 90 days. Give a decision threshold for continuing or changing direction. No compulsory projects.',
  future: 'Explain a longer-term career choice and a sign the alternative would be worth exploring.',
  next: 'Finish with a specific next decision readers can make independently. No checklist.',
};
export type ProfileText = Record<keyof typeof profileFields,string>;
export type RoleText = Record<keyof typeof roleFields,string>;
export type ReportText = { profile: ProfileText; roles: Record<string,RoleText> };

export function buildReportPrompt(context: ReportContext) {
  const { modern, limited, sparse, profile, roles } = context;
  const input = { profile, roles: Object.fromEntries(roles.map(({title,summary,themes,scores},i) =>
    ['role'+(i+1), {title, summary, themes, scores}])) };
  return [
    'Write a personal career decision guide in plain English using only the supplied assessment and occupations. Address the reader as you. Make the work easy to picture. Give concrete, different reasoning for every role.',
    'Return a JSON object with keys profile and roles. Each profile field and each role field must be a distinct complete paragraph of about 40 to 70 words. Use the exact role keys from input, one object per role. No other keys, markup, links, score numbers, percentages, role IDs or headings in prose. End each paragraph with punctuation. Use plain ASCII. The application supplies scores and titles.',
    'Profile field instructions '+JSON.stringify(profileFields),
    'Fields required inside each role '+JSON.stringify(roleFields),
    'Do not assume school, mentors, work history, contacts, location, money, private data or access to a project. No invented biography, homework, salary, hiring forecast, entry credentials, diagnosis or promises. Discuss possible conditions and decisions. Self-reports do not prove ability or eligibility. Missing evidence must stay unknown.',
    modern ? 'Saved fit uses interests 65%, work style 20% and self-rated skills 15%. Values and AI have no ranking weight. Never rerank. Small differences do not decide. Interest themes are broad. Each style, values, skill and AI item is a single self-rating. Stability means predictable hours, impact means community benefit, digitalFluency refers to simple scripts, analysis to checking evidence. Do not infer stress tolerance or learning ability.'
      : 'Use the original saved occupations and evidence. Do not apply modern weights or infer a current score.',
    sparse ? 'Limited historical snapshot. Discuss the actual work and conditional preferences. Do not infer specific traits from totals. Adapt prompts to available evidence.' : '',
    limited ? 'OVERRIDE all recommendations. The occupations are unordered examples only. No scores, rankings, favorites, preferred paths or best matches. Give neutral comparisons and questions to clarify preferences.' : 'Keep the saved order. Compare only the supplied roles.',
    'Assessment data '+JSON.stringify(input),
  ].join('\n');
}

export function parseReport(text: string, context: ReportContext): ReportText {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw Error('report_invalid_json'); }
  function record(value: unknown): Record<string,unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('report_incomplete');
    return value as Record<string,unknown>;
  }
  const root = record(data);
  const roles = record(root.roles);
  if (Object.keys(roles).length !== context.roles.length) throw Error('report_role_count');
  const seen = new Set<string>();
  function fields<T extends Record<string,string>>(raw: unknown, spec: T) {
    const source = record(raw);
    return Object.fromEntries(Object.keys(spec).map(key => {
      const v = source[key];
      if (typeof v !== 'string') throw Error('report_missing_section');
      const value = v.replace(/\s+/g,' ').trim();
      if (value.length < 65 || /\S{60}/.test(value) || value.length > 950 || !/[.!?]["'”’]?$/.test(value) ||
          /https?:|www\.|\S+@\S+|\d\s*(%|\/100|percent)|\brole\d+\b|\b(?:your mentor|your professor|your campus)\b/i.test(value) ||
          /[^\x20-\x7e\u00a0-\u00ff\u2010-\u2026\u2192]/.test(value) ||
          (context.limited && /\b(?:best (?:fit|match|career|option)|top (?:choice|match|pick|career)|strongest match|first choice|ranked first|number one)\b/i.test(value))) throw Error('report_invalid_paragraph');
      if (seen.has(value.toLowerCase())) throw Error('report_repeated_content');
      seen.add(value.toLowerCase());
      return [key,value];
    })) as Record<keyof T,string>;
  }
  return { profile: fields(root.profile,profileFields), roles: Object.fromEntries(context.roles.map((r,i) =>
    [r.id, fields(roles['role'+(i+1)],roleFields)])) };
}
