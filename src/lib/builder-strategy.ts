import { analyzePosting, demonstratedAction } from './builder-evidence';
import type { Draft } from './builder-model';
import type { Signals } from './builder-guide';

export type Occupation = { code: string; title: string; summary: string };
export const stages = {
  student: 'Student or first job',
  graduate: 'Recent graduate',
  professional: 'Professional',
  transition: 'Career change',
  lead: 'Team leader',
  expert: 'Senior specialist',
};
export type Stage = keyof typeof stages;
export type Plan = {
  stage: Stage;
  occupation?: Occupation;
  focus: string[];
  evidence: string[];
  priorities: string[];
  postingFocus?: string[];
  needs?: ReturnType<typeof analyzePosting>['needs'];
};
const aliases: Record<string, string> = {
  'software engineer': '15-1252.00',
  'backend engineer': '15-1252.00',
  'frontend engineer': '15-1252.00',
  'full stack developer': '15-1252.00',
  'backend developer': '15-1252.00',
  'ux designer': '15-1255.00',
  'ui designer': '15-1255.00',
  'product designer': '15-1255.00',
  'operations manager': '11-1021.00',
  'project manager': '13-1082.00',
  'marketing specialist': '13-1161.00',
  'digital marketing specialist': '13-1161.00',
  'market research analyst': '13-1161.00',
  accountant: '13-2011.00',
  auditor: '13-2011.00',
  rn: '29-1141.00',
  'customer support specialist': '43-4051.00',
  'sales director': '11-2022.00',
  'cybersecurity analyst': '15-1212.00',
};
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
const titleKey = (s: string) =>
  normalize(s)
    .replace(/^(?:(?:entry level|senior|junior|staff|principal|sr|jr|lead|associate|graduate) )+/, '')
    .replace(/ies$/, 'y')
    .replace(/([a-z]{3,}[^s])s$/, '$1');
export function occupationFor(catalog: Occupation[], target: string) {
  const key = titleKey(target);
  if (!key) return;
  const exact = catalog.find((o) => titleKey(o.title) === key || o.code === aliases[key]);
  if (exact) return exact;
  // Only accept a unique full title, never choose by a single shared word.
  const found = catalog.filter((o) =>
    o.title.split(/, | and /).some((part) => titleKey(part) === key && key.includes(' ')),
  );
  return found.length === 1 ? found[0] : undefined;
}
const ignore = new Set(
  'job responsibilities qualification required preferred skills degree role minimum experience position must company working work years lead senior professional first level junior about which other based using including ensure may provide also staff related into will ability such well team good able their have from with that they these those prepare system general activities program entry full part time used strong'.split(
    ' ',
  ),
);
function stem(word: string) {
  return word.length >= 5 ? word.replace(/ies$/, 'y').replace(/s$/, '') : word;
}
function tokens(s: string) {
  return [
    ...new Set(
      normalize(s)
        .split(' ')
        .map(stem)
        .filter((t) => t.length >= 4 && !ignore.has(t) && !/^\d+$/.test(t)),
    ),
  ];
}
// Only pass terms that are present in the candidate's own evidence. Never send the posting.
export function supportedFocus(d: Draft, posting: string, verified: string[]) {
  const evidence = d.jobs
    .map((j) => j.lines)
    .concat(d.projects)
    .flatMap(text=>text.split('\n'))
    .filter(demonstratedAction)
    .join('\n');
  const actual = new Set(tokens(evidence));
  const terms = tokens(posting).filter((t) => actual.has(t));
  const inEvidence = ' ' + normalize(evidence) + ' ';
  const mentioned = ' ' + normalize(posting) + ' ';
  const listed = d.skills
    .split(/[\n,;|•]/)
    .map((t) => t.replace(/^.*:\s*/, '').trim())
    .filter(
      (t) =>
        t.length >= 2 && t.length <= 40 && /^[\w +#.-]+$/.test(t) && mentioned.includes(' ' + normalize(t) + ' '),
    );
  const supported = [...verified, ...listed].filter(
    (t) => normalize(t) && inEvidence.includes(' ' + normalize(t) + ' '),
  );
  return [...new Map([...supported, ...terms].map((t) => [normalize(t), t])).values()].slice(0, 20);
}

export function detectStage(d: Draft): Stage {
  const current = d.jobs.find((j) => j.lines.trim());
  if (!current) return d.projects.trim() || d.education.trim() ? 'student' : 'professional';
  if (/\b(intern|internship|student|trainee|apprentice)\b/i.test(current.title)) return 'student';
  if (/\b(manager|supervisor|head of|director|team lead|vp)\b/i.test(current.title)) return 'lead';
  if (/\b(senior|principal|architect|staff|specialist iii)\b/i.test(current.title)) return 'expert';
  return 'professional';
}
export function strategy(
  d: Draft,
  target: string,
  posting: string,
  s: Signals,
  catalog: Occupation[],
  stage?: Stage,
  override?: string,
): Plan {
  const headline = posting.trim().split('\n')[0]?.trim() || '';
  const title = target || (!headline.includes('.') && headline.length <= 75 ? headline : '') || d.role;
  const occupation =
    override !== undefined ? catalog.find((o) => o.code === override) : occupationFor(catalog, title);
  const work = d.jobs
    .map((j) => j.lines)
    .concat(d.projects)
    .join('\n');
  const available = new Set(tokens(work));
  const relevant = tokens([title, posting, occupation?.summary || ''].join(' '));
  const focus = relevant.filter((t) => available.has(t)).slice(0, 15);
  const inWork = ' ' + normalize(work) + ' ';
  const listed = d.skills
    .split(/[\n,;|•]/)
    .map((t) => t.replace(/^.*:\s*/, '').trim())
    .filter((t) => t.length > 1 && t.length <= 40);
  const evidence = [
    ...new Map(
      [...s.applied, ...listed]
        .filter((t) => normalize(t) && inWork.includes(' ' + normalize(t) + ' '))
        .map((t) => [normalize(t), t]),
    ).values(),
  ];
  const priorities = [
    ...new Set([
      ...s.priority,
      ...tokens(title),
      ...tokens(posting)
        .filter((t) => available.has(t))
        .slice(0, 10),
    ]),
  ];
  return {
    stage: stage || detectStage(d),
    needs: analyzePosting(posting).needs,
    occupation,
    focus,
    evidence,
    priorities,
    postingFocus: posting.trim()
      ? supportedFocus(d, posting, s.criteria?.filter((c) => c.kind === 'skill').map((c) => c.term) || [])
      : [],
  };
}

// Rank the candidate's completed answer, without copying text from the posting.
export function postingWeight(text: string, plan: Plan) {
  if (!plan.postingFocus?.length) return 0;
  const words = new Set(tokens(text));
  const phrase = ' ' + normalize(text) + ' ';
  return plan.postingFocus.reduce((score, term) => {
    if (!words.has(normalize(term)) && !phrase.includes(' ' + normalize(term) + ' ')) return score;
    return score + (plan.evidence.some((e) => normalize(e) === normalize(term)) ? 2 : 1);
  }, 0);
}
export const stageAdvice: Record<Stage, string> = {
  graduate: 'Show what you delivered in an internship or a class project.',
  student: 'Start with projects, coursework and evidence of what you made.',
  professional: 'Show a result and the work behind it.',
  transition: 'Use examples of work that carries over to the new role.',
  lead: 'Separate your decisions from what the team achieved.',
  expert: 'Explain the constraint, your technical choice and how you verified it.',
};
type Specialty = [RegExp, string, string, string, RegExp?];
// The catalog guides questions. These labels and examples must never become applicant facts.
const specialties: Specialty[] = [
  [
    /\b(?:apis?|backend|software|web service|deployment|data pipeline|source code|latency|response time|webhooks?|integration tests?|unit tests?|server|database|microservices?|debugged)\b/i,
    'Software delivery',
    'What constraint did you face and what did you change?',
    'How did you check reliability, speed or correctness?',
    /^15-/,
  ],
  [
    /\b(?:incidents?|security|alerts?|access controls?|risks?)\b/i,
    'Risk & controls',
    'What risk did you identify and what was your role?',
    'How did you verify that the control worked?',
    /^15-1212/,
  ],
  [
    /\b(?:marketing|ads?|campaigns?|newsletter|seo|content|leads|social media|audience|traffic|conversion)\b/i,
    'Audience development',
    'Which audience and channel did you choose, and why?',
    'What happened over the same period? Distinguish reach from actual sales.',
    /^(11-2021|13-1161)/,
  ],
  [
    /\b(?:ledger|accounts?|audit|invoices?|closing|reconcil\w+|tax|financial statements?|payroll)\b/i,
    'Financial accuracy',
    'What did you reconcile or verify, and how often?',
    'What discrepancy or delay did you resolve?',
    /^13-20/,
  ],
  [
    /\b(?:patients?|nursing|triage|clinical|clinical handoffs?|ward|discharge|care plans?)\b/i,
    'Care coordination',
    'What was your responsibility during the shift or handoff?',
    'How did you verify follow-up? Leave out patient names and identifying details.',
    /^29-11/,
  ],
  [
    /\b(?:campaigns?|brand|designs?|layouts?|prototype\w*|wireframes?|interface|usability|figma|typography|illustrations?)\b/i,
    'Design decisions',
    'What brief or user problem shaped this design?',
    'What did you revise after feedback or testing?',
    /^(27-10|15-1255)/,
  ],
  [
    /\b(?:warehouse|inventory|operations|delivery|orders?|suppliers?|fulfillment|schedule|logistics|shipments?)\b/i,
    'Operational planning',
    'Which bottleneck, handoff or scheduling issue did you handle?',
    'What changed for customers, suppliers or the next team?',
    /^(11-1021|13-108)/,
  ],
  [
    /\b(?:customer|calls?|support tickets?|complaints?|escalations?|help desk)\b/i,
    'Customer service',
    'What did you resolve and what was escalated?',
    'How did you check that the issue stayed resolved?',
    /^43-4051/,
  ],
  [
    /\b(?:sales|revenue|contracts?|clients?|pipeline|prospects?|renewals?)\b/i,
    'Client relationships',
    'What part of the customer relationship did you own?',
    'Which decision or outcome can you attribute to your work?',
    /^(41-|11-2022)/,
  ],
  [
    /\b(?:managed (?:a |the )?team|led (?:a |the )?team|direct reports|hired|trained|mentored|coached|supervised|delegated)\b/i,
    'People development',
    'Who did you support and what did you personally change?',
    'What did the team deliver and which results were shared?',
  ],
  [
    /\b(?:students?|classroom|curriculum|learning|lessons?|workshops?)\b/i,
    'Teaching & learning',
    'What did learners need help with?',
    'What showed that learners could apply it?',
    /^25-/,
  ],
  [
    /\b(?:research|survey|experiment|interviewed|sample|tested)\b/i,
    'Research & validation',
    'How did you select participants, inputs or tests?',
    'What did you learn and how did the finding change the work?',
  ],
];
export function guidedPrompt(plan: Plan, line: string, measured: boolean, project: boolean) {
  const matched = specialties.filter(([pattern]) => pattern.test(line));
  const people = matched.find((x) => x[1] === 'People development');
  const choice = people || matched.find((item) => item[4]?.test(plan.occupation?.code || '')) || matched[0];
  const scope = project
    ? 'What did you personally build or test?'
    : plan.stage === 'lead'
      ? 'Which decision was yours and what did the team do?'
      : plan.stage === 'transition'
        ? 'Which part of this work also matters in your target role?'
        : plan.stage === 'expert'
          ? 'What technical trade-off did you resolve?'
          : 'What was your specific contribution?';
  const label = choice?.[1];
  const reportedChange =
    measured && /\b(?:by (?:\w+ing)|using|through|this (?:reduced|increased|saved|improved))\b/i.test(line);
  return {
    label,
    ask: reportedChange
      ? 'How was this result measured, and over what period?'
      : measured
        ? 'What did you change to achieve this result?'
        : choice?.[2] || scope,
    next: reportedChange
      ? 'What was your part in the change, and who else contributed?'
      : measured
        ? 'What were the starting point, time period and scope?'
        : choice?.[3] || 'What did someone do differently because of this work?',
    hint: project ? 'Describe your own part, even on a group project.' : scope,
    score:
      tokens(line).filter((t) => plan.focus.includes(t)).length +
      (choice?.[4]?.test(plan.occupation?.code || '') ? 5 : 0) +
      (measured ? 9 : 0) +
      (plan.stage === 'lead' && label === 'People development' ? 6 : 0) +
      (project && ['student', 'transition'].includes(plan.stage) ? 6 : 0),
  };
}
export function sectionFocus(d: Draft, plan: Plan) {
  if (plan.stage === 'graduate') return d.jobs.some(j=>j.lines.trim())?'experience':d.projects?'projects':'education';
  if (plan.stage === 'student') return d.projects ? 'projects' : d.education ? 'education' : 'experience';
  if (plan.stage === 'transition' && d.projects && plan.focus.some((k) => tokens(d.projects).includes(k)))
    return 'projects';
  return 'experience';
}
