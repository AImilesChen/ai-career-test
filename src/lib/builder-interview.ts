import { findings, note, followUp, type Finding, type Notes } from './builder-coach';
import type { Draft } from './builder-model';
import { occupationFor, type Occupation, type Plan } from './builder-strategy';
import type { Signals } from './builder-guide';

const strip = (s: string) =>
  s
    .trim()
    .replace(/^(?:[•*-]|\d+[.)])\s*/, '')
    .trim();
export function placeholder(s: string) {
  const v = strip(s);
  return (
    !!v &&
    ((/^(?:asdf\w*|as+[ds]+|ass+|s[ds]+[fg]*|[as]df[ghj]*|ssdc|qwer\w*|zxcv\w*|test\d*|lorem ipsum|xxx+|tbd|placeholder)[.!?]*$/i.test(
      v,
    ) &&
      (v !== v.toUpperCase() || (v.length >= 4 && !/^TEST$/.test(v)))) ||
      /^(.)\1{3,}$/.test(v) ||
      !/[\p{L}\p{N}]/u.test(v))
  );
}
export function useful(s: string) {
  const v = strip(s);
  return (
    !v.split(/\s+/).every(placeholder) &&
    !placeholder(v) &&
    !!note(v) &&
    (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]{3}/u.test(v) ||
      ((v.match(/[\p{L}\p{N}]+/gu) || []).length >= 2 && (v.match(/\p{L}/gu) || []).length >= 4))
  );
}
export function invalidJobDate(dates: string, manual: boolean) {
  return placeholder(dates) || (manual && !!dates.trim() && !/\d{2}|\b(present|current|ongoing|now)\b/i.test(dates));
}
const containsPlaceholder = (s: string) =>
    s.split('\n').some((line) => placeholder(line) && /[\p{L}\p{N}]/u.test(line));

export function detailProblem(d: Draft, manual: boolean) {
  const role = d.jobs.findIndex((job) => invalidJobDate(job.dates, manual));
  if (role >= 0) return { field: 'dates', role, message: 'Check the dates for role ' + (role + 1) + ' or leave them blank.' };
  if (containsPlaceholder(d.skills))
    return { field: 'skills', message: 'Choose a skill, enter your own or leave Skills blank.' };
  if (containsPlaceholder(d.education))
    return { field: 'education', message: 'Enter your education or leave Education blank.' };
}

export function issue(d: Draft, manual: boolean) {
  if ((manual && !d.name.trim()) || placeholder(d.name)) return 'Enter your name.';
  if (
    manual &&
    d.contact.trim() &&
    !/(?:^|[\s|,;])[^\s@,;|]+@[^\s@,;|]+\.[^\s@,;|.]+(?:$|[\s|,;])/.test(d.contact) &&
    !/\d{7}/.test(d.contact.replace(/[ .()–+-]/g, ''))
  )
    return 'Enter a valid email or phone number, or leave it blank.';
  if (d.jobs.some((j) => placeholder(j.title) || placeholder(j.company)))
    return 'Check the job title and company. Leave unknown details blank.';
  const detail = detailProblem(d, manual);
  if (detail) return detail.message;
  const projects = d.projects
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean);
  if (d.jobs.some((j) => containsPlaceholder(j.lines)))
    return 'Replace the placeholder in your work example with a task you handled.';
  if (containsPlaceholder(d.projects)) return 'Add a real project example below the title.';
  if ([d.contact, d.summary, d.certifications, d.other].some(containsPlaceholder))
    return 'Replace the placeholder text with your own details or remove it.';
  if (
    manual &&
    projects.some(
      (block) =>
        !block
          .split('\n')
          .slice(1)
          .some((l) => useful(l) && !/^.{0,16}\d{4}$/.test(l.trim())),
    )
  )
    return 'Below the project title, describe one thing you built, tested or delivered.';
  const work = d.jobs.flatMap((j) => j.lines.split('\n')).filter((s) => s.trim());
  if (manual && work.some((v) => !useful(v))) return 'Describe an action and what you worked on, one example per line.';
  if (![...work, ...d.projects.split('\n')].some(useful))
    return 'Add one work or project example. Include what you did and what you worked on.';
  return '';
}
export function searchRoles(catalog: Occupation[], query: string) {
  const q = query.toLowerCase().trim().replace(/\s+/g, ' ');
  if (q.length < 2) return [];
  const tokens = q.split(' ');
  const score = (t: string) => (t === q ? 0 : t.startsWith(q) ? 1 : t.includes(' ' + q) ? 2 : 3);
  const exact = occupationFor(catalog, q);
  const relevant = catalog
    .filter((o) => tokens.every((t) => o.title.toLowerCase().includes(t)))
    .sort((a, b) => score(a.title.toLowerCase()) - score(b.title.toLowerCase()) || a.title.length - b.title.length)
    .slice(0, 5);
  return exact ? [exact, ...relevant.filter((o) => o.code !== exact.code)].slice(0, 5) : relevant;
}
const examples: [RegExp, string, string[]][] = [
  [
    /\b(database|dba|sql)\b/i,
    'I reviewed slow queries and adjusted indexes for the reporting database.',
    ['Query performance', 'Backup & recovery', 'Access controls', 'Data migration'],
  ],
  [
    /\b(support|service|success|help desk)\b/i,
    'I trained new agents to resolve billing questions.',
    ['Escalations', 'Team training', 'Customer feedback'],
  ],
  [
    /\b(developer|engineer|programmer)\b/i,
    'I built an API to track shipments for the warehouse team.',
    ['Delivery', 'Reliability', 'Testing'],
  ],
  [
    /\b(design|designer|ux|ui)\b/i,
    'I tested the checkout flow with shoppers and revised the form labels.',
    ['User research', 'Prototyping', 'Accessibility'],
  ],
  [
    /\b(marketing|sales|account executive)\b/i,
    'I compared campaign results to plan the next product launch.',
    ['Audience', 'Campaigns', 'Sales results'],
  ],
  [
    /\b(analyst|analytics|data)\b/i,
    'I analyzed returns to identify recurring product issues.',
    ['Data sources', 'Analysis', 'Reporting'],
  ],
  [
    /\b(nurse|clinical|medical)\b/i,
    'I coordinated discharge instructions with patients and their families.',
    ['Patient care', 'Handoffs', 'Documentation'],
  ],
  [/./, 'I coordinated shift schedules for the weekend team.', ['Key task', 'Tools used', 'Who benefited']],
];
export function workGuide(title: string) {
  const [, example, topics] = examples.find(([re]) => re.test(title)) || examples[examples.length - 1];
  return { example, topics };
}
export const ideas: Record<string, string> = {
  'Query performance': 'Which query was slow, what did you change, and how did you check the result?',
  'Backup & recovery': 'Which systems did you back up? How did you verify a restore?',
  'Access controls': 'Who needed access, and how did you review permissions?',
  'Data migration': 'What data did you move, and how did you check for missing records?',
  Escalations: 'Describe a difficult case. What did you resolve personally?',
  'Team training': 'Who did you train, what did you teach, and what could they do afterwards?',
  'Customer feedback': 'What pattern did you notice, and who used your findings?',
  Delivery: 'Which feature did you ship and who used it?',
  Reliability: 'Which failure did you trace and how did you prevent it from recurring?',
  Testing: 'What behavior did your tests cover? Which issue did they catch?',
  'User research': 'Who did you interview and how did your findings affect the design?',
  Prototyping: 'Which workflow did you prototype? What did you change after testing?',
  Accessibility: 'What barrier did you find and how did you check the fix?',
  Audience: 'Who were you trying to reach? How did you choose a channel?',
  Campaigns: 'What did you launch, and how did you judge its performance?',
  'Sales results': 'Which accounts or sales stages did you handle? What changed?',
  'Data sources': 'What data did you combine? How did you check its quality?',
  Analysis: 'What question did you investigate and what did you find?',
  Reporting: 'Who used the report and what decision did it support?',
  'Patient care': 'Which care task did you handle? Omit personal patient details.',
  Handoffs: 'What information did you coordinate between shifts?',
  Documentation: 'What did you document and who used it?',
  'Key task': 'What did you deliver in a typical week?',
  'Tools used': 'Which tool did you use and what did you make with it?',
  'Who benefited': 'Who used your work, and what did it help them do?',
};
export type Prompt = { entry: Finding; key: string; ask: string; hint: string; kind: 'detail' | 'method' | 'outcome' };
const result =
  /\b(?:reduced|cut|improved|increased|saved|grew|fell|dropped|rose|decreased|shortened|went from|resulted in|enabled|helped|allowed|led to)\b/i;
const method = /\b(?:by \w+ing|using|through|automated|implemented|with (?:a|an|the))\b/i;
function questions(f: Finding, plan: Plan): Prompt[] {
  const line = f.text;
  const detail = (ask: string, hint: string): Prompt => ({ entry: f, key: f.id, kind: 'detail', ask, hint });
  const impact: Prompt = {
    entry: f,
    key: f.id + '-outcome',
    kind: 'outcome',
    ask: 'What changed for the people who used your work?',
    hint: 'Describe an observed result or decision. Numbers are optional.',
  };
  const technique: Prompt = {
    entry: f,
    key: f.id + '-method',
    kind: 'method',
    ask: 'How did you do this?',
    hint: 'Describe a specific step, tool or decision in a sentence.',
  };
  const hasResult = f.measured || result.test(line);
  const hasMethod = method.test(line);
  let first = detail(f.question, f.hint);
  if (/^(What has actually|What .*completed)/.test(f.question)) return [first];
  if (/\b(?:query|queries|sql|indexes|databases?|backup|backups)\b/i.test(line)) {
    first = detail(
      'Which database or workload did you support?',
      'Name its purpose, size or users. Leave out private details.',
    );
    technique.ask = /backup|restore/i.test(line)
      ? 'How did you check that data could be restored?'
      : 'What did you change in the database or queries?';
    impact.ask = 'What changed for users, reliability or response time?';
  } else if (/\b(?:support|trained|training|onboarding|agents|coached)\b/i.test(line)) {
    first = detail('Who did you support or train?', 'Describe your role and the team or customers you worked with.');
    technique.ask = 'What did you put in place to help them?';
    impact.ask = 'What changed for the team or its customers?';
  } else if (f.area === 'projects') {
    technique.ask = 'How did you test or refine your contribution?';
    impact.ask = 'How did people use or respond to the project?';
  } else if (plan.stage === 'transition') {
    first = detail(
      'Which part of this work would you repeat in your next role?',
      'Describe one decision or task you handled yourself.',
    );
  }
  if (f.next && !hasResult && first.ask === f.question && f.next !== first.ask && f.label !== 'Work delivered')
    impact.ask = followUp(f);
  if (hasResult)
    return hasMethod
      ? [detail('How did you verify this result?', 'Mention how you checked it, if known.')]
      : [technique];
  const hasScope =
    /\b(?:\d+ (?:agents|employees|people|users|customers|clients|hires|students|stores|teams|sites)|across|for the|for a)\b/i.test(
      line,
    );
  return [
    ...(!hasScope && !hasMethod ? [first] : []),
    ...(!hasMethod && !/how did|what .* (?:do|build|use|change|create|test)/i.test(first.ask) ? [technique] : []),
    impact,
  ];
}
export function interview(d: Draft, s: Signals, plan: Plan) {
  const entries = findings(d, { ...s, priority: plan.priorities }, plan).filter((f) => useful(f.text));
  const groups = entries.map((f) => questions(f, plan));
  const asked = new Set<string>();
  const covered = new Set<string>();
  return [0, 1, 2].flatMap((round) => {
    const fresh: Prompt[] = [],
      repeat: Prompt[] = [];
    for (const group of groups) {
      const p = group[round];
      if (!p) continue;
      const key = p.entry.id + '\n' + p.ask;
      if (asked.has(key)) continue;
      asked.add(key);
      (covered.has(p.ask) ? repeat : fresh).push(p);
      covered.add(p.ask);
    }
    return [...fresh, ...repeat];
  });
}
export function answered(p: Prompt, notes: Notes) {
  if (notes[p.key]?.trim()) return false;
  const detail = notes[p.entry.id] || '';
  if (p.kind === 'method') return method.test(detail);
  if (p.kind === 'outcome') return result.test(detail + ' ' + (notes[p.entry.id + '-method'] || ''));
  return false;
}
