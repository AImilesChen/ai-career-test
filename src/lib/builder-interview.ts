import { topicsFor, cautious } from './builder-evidence';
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
// A short task cue can be expanded later. Keep the stricter standard for finished examples.
export function taskCue(line: string) {
  const text = strip(line);
  if (!text || placeholder(text) || !note(text) || useful(text)) return '';
  return /^(?:[\p{L}][\p{L}\p{M}\d+#-]{1,39}|R|C)[.!?]?$/u.test(text) ? text : '';
}

export function workProblem(d: Draft) {
  for (const [index, job] of d.jobs.entries()) {
    const row = job.lines.split('\n').findIndex((line) => line.trim() && !useful(line) && !taskCue(line));
    if (row >= 0) return { index, row };
  }
}

export function invalidJobDate(dates: string, manual: boolean) {
  return (
    placeholder(dates) || (manual && !!dates.trim() && !/\d{2}|\b(present|current|ongoing|now)\b/i.test(dates))
  );
}
const containsPlaceholder = (s: string) =>
  s.split('\n').some((line) => placeholder(line) && /[\p{L}\p{N}]/u.test(line));

export type InputProblem = {
  field:
    | 'name'
    | 'contact'
    | 'title'
    | 'company'
    | 'dates'
    | 'skills'
    | 'education'
    | 'projects'
    | 'lines'
    | 'other';
  role?: number;
  message: string;
};
export function validationProblem(d: Draft, manual: boolean): InputProblem | undefined {
  if ((manual && !d.name.trim()) || placeholder(d.name)) return { field: 'name', message: 'Enter your name.' };
  if (
    manual &&
    d.contact.trim() &&
    !/(?:^|[\s|,;])[^\s@,;|]+@[^\s@,;|]+\.[^\s@,;|.]+(?:$|[\s|,;])/.test(d.contact) &&
    !/\d{7}/.test(d.contact.replace(/[ .()–+-]/g, ''))
  )
    return { field: 'contact', message: 'Enter a valid email or phone number, or leave it blank.' };
  for (const [index, job] of d.jobs.entries()) {
    if (placeholder(job.title))
      return { field: 'title', role: index, message: 'Choose a job title or leave it blank.' };
    if (placeholder(job.company))
      return { field: 'company', role: index, message: 'Enter a company name or leave it blank.' };
  }
  const role = d.jobs.findIndex((job) => invalidJobDate(job.dates, manual));
  if (role >= 0)
    return { field: 'dates', role, message: 'Check the dates for role ' + (role + 1) + ' or leave them blank.' };
  if (containsPlaceholder(d.skills))
    return { field: 'skills', message: 'Choose a skill, enter your own or leave Skills blank.' };
  if (containsPlaceholder(d.education))
    return { field: 'education', message: 'Enter your education or leave Education blank.' };
  const projects = d.projects
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean);
  if (d.jobs.some((j) => containsPlaceholder(j.lines)))
    return { field: 'lines', message: 'Replace the placeholder in your work example with a task you handled.' };
  if (containsPlaceholder(d.projects))
    return { field: 'projects', message: 'Add a real project example below the title.' };
  if ([d.contact, d.summary, d.certifications, d.other].some(containsPlaceholder))
    return { field: 'other', message: 'Replace the placeholder text with your own details or remove it.' };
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
    return {
      field: 'projects',
      message: 'Below the project title, describe one thing you built, tested or delivered.',
    };
  const work = d.jobs.flatMap((j) => j.lines.split('\n')).filter((s) => s.trim());
  if (manual && workProblem(d))
    return { field: 'lines', message: 'Enter a task or a keyword for each work example.' };
  if (manual && work.some(taskCue)) return;
  if (![...work, ...d.projects.split('\n')].some(useful))
    return {
      field: 'lines',
      message: 'Add one work or project example. Include what you did and what you worked on.',
    };
}

export function issue(d: Draft, manual: boolean) {
  return validationProblem(d, manual)?.message || '';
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
    /\b(?:project|programme?|program)\s+(?:management|managers?|coordinators?|leads?|directors?|specialists?)\b|\bpmo\b/i,
    'I tracked project milestones and flagged delays for the delivery team.',
    ['Milestones', 'Dependencies', 'Project risks'],
  ],
  [
    /\b(?:accountants?|bookkeepers?|accounting|finance clerks?)\b/i,
    'I checked vendor invoices against purchase orders.',
    ['Reconciliation', 'Invoices', 'Accounts'],
  ],
  [
    /\b(?:operations|logistics|warehouse|inventory)\b/i,
    'I tracked shipments and investigated late deliveries.',
    ['Operations', 'Inventory', 'Scheduling'],
  ],
  [
    /\b(?:recruiters?|human resources|HR|talent acquisition)\b/i,
    'I coordinated interviews with hiring teams.',
    ['Recruitment', 'Onboarding', 'Hiring teams'],
  ],
  [
    /\b(?:teachers?|tutors?|instructors?|trainers?)\b/i,
    'I prepared lessons and reviewed student work.',
    ['Lessons', 'Feedback', 'Learning'],
  ],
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
    /\b(sales|selling|account executive|retail)\b|销售/i,
    'Followed up with customers about orders.',
    ['Leads', 'Quotes', 'Orders'],
  ],
  [
    /\b(marketing)\b/i,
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
  Leads: 'How did you follow up with potential customers?',
  Quotes: 'What did you prepare quotes for?',
  Orders: 'What questions did customers have about their orders?',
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
const tasks: Record<string, string[]> = {
  Milestones: [
    'Managed project schedules',
    'Coordinated cross-functional teams',
    'Monitored project budgets',
    'Prepared project reports',
    'Managed project risks',
  ],
  Reconciliation: ['Reconciled accounts', 'Reviewed vendor invoices', 'Prepared financial reports'],
  Operations: ['Tracked shipments', 'Coordinated staff schedules', 'Checked inventory records'],
  Recruitment: ['Reviewed job applications', 'Coordinated interviews', 'Organized onboarding sessions'],
  Lessons: ['Prepared lesson materials', 'Assessed student progress', 'Delivered individual feedback'],
  Leads: ['Followed up with leads', 'Prepared sales quotes', 'Tracked customer orders'],
  'Query performance': ['Optimized SQL queries', 'Verified database backups', 'Reviewed access permissions'],
  Escalations: ['Answered customer questions', 'Resolved billing issues', 'Trained new agents'],
  Delivery: ['Built an API', 'Fixed application bugs', 'Wrote automated tests'],
  'User research': ['Interviewed users', 'Designed prototypes', 'Tested page accessibility'],
  Audience: ['Developed marketing campaign plans', 'Wrote email content', 'Analyzed campaign results'],
  'Data sources': ['Cleaned datasets', 'Built dashboards', 'Prepared reports'],
  'Patient care': ['Monitored patients', 'Coordinated handoffs', 'Updated patient records'],
};

export function taskOptions(title: string, cue: string) {
  const guide = workGuide(cue);
  const matched = guide.topics[0] !== 'Key task';
  const source = matched ? guide : workGuide(title);
  const choices = tasks[source.topics[0]] || [];
  const ask = source.topics[0] === 'Leads' ? 'Which sales task did you handle?' : 'What was one task you handled?';
  return { choices, matched, ask, example: source.example };
}

export type Prompt = {
  entry: Finding;
  key: string;
  ask: string;
  hint: string;
  kind: 'detail' | 'method' | 'outcome' | 'task';
};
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
  if (/\b(?:sales quotes?|quotations?|price quotes?)\b/i.test(line)) {
    first = detail(
      'What did you prepare quotes for?',
      'Describe the product or service and who needed the quote. Leave out client names.',
    );
    technique.ask = 'How did you check pricing or customer requirements?';
    impact.ask = 'How did the customer or sales team use the quote?';
  } else if (/\b(?:query|queries|sql|indexes|databases?|backup|backups)\b/i.test(line)) {
    first = detail(
      'Which database or workload did you support?',
      'Name its purpose, size or users. Leave out private details.',
    );
    technique.ask = /backup|restore/i.test(line)
      ? 'How did you check that data could be restored?'
      : 'What did you change in the database or queries?';
    impact.ask = 'What changed for users, reliability or response time?';
  } else if (/\b(?:support|trained|training|onboarding|agents|coached)\b/i.test(line)) {
    first = detail(
      'Who did you support or train?',
      'Describe your role and the team or customers you worked with.',
    );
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
  if (!cautious.test(line)) {
    const topics = topicsFor(line);
    if (
      plan.stage === 'lead' &&
      /\b(?:coached|mentored|supervised|trained|managed|led|directed)\b[^.!?]*\b(?:team|employees|people|engineers|agents|staff|hires|analysts|developers|reps)\b/i.test(
        line,
      )
    ) {
      technique.ask = 'Which decision did you make, and what did the team deliver?';
      impact.ask = 'How did you check the team’s results?';
    } else if (plan.stage === 'graduate' && f.area === 'work') {
      technique.ask = 'Which part did you handle independently, and how did you check it?';
      impact.ask = 'Who used your work after you handed it over?';
    } else if (topics.includes('quality')) {
      technique.ask = 'How did you find and fix data errors?';
      impact.ask = 'What changed in data accuracy or reporting time?';
    } else if (topics.includes('reliability')) {
      technique.ask = 'What was the bottleneck and how did you test your fix?';
      impact.ask = 'How did performance compare under the same workload?';
    } else if (topics.includes('marketing')) {
      impact.ask = 'Which audience responded, and how did you measure that response?';
    } else if (topics.includes('acquisition')) {
      impact.ask = 'What happened to the accounts or deals you handled?';
    }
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
export function interview(d: Draft, s: Signals, plan: Plan, manual = false) {
  const entries = findings(d, { ...s, priority: plan.priorities }, plan);
  const weight = (f: Finding) =>
    Math.max(
      0,
      ...topicsFor(f.text).map((topic) => {
        const need = plan.needs?.get(topic);
        return need === 'required' ? 3 : need === 'responsibility' ? 2 : need === 'preferred' ? 1 : 0;
      }),
    );
  entries.sort((a, b) => weight(b) - weight(a));
  const cues: Prompt[][] = manual
    ? entries
        .filter((f) => f.area === 'work' && taskCue(f.text))
        .map((entry) => {
          const { ask, example } = taskOptions(d.jobs[entry.index].title, entry.text);
          return [{ entry, kind: 'task', key: entry.id + '-task', ask, hint: 'Example — ' + example }];
        })
    : [];
  const groups = [...cues, ...entries.filter((f) => useful(f.text)).map((f) => questions(f, plan))];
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
// Replace only the cue that the user explicitly expanded. Leave the form intact on Back.
export function expandTasks(d: Draft, prompts: Prompt[], notes: Notes): Draft {
  const jobs = d.jobs.slice();
  for (const { entry, kind, key } of prompts) {
    if (kind !== 'task' || !useful(notes[key] || '')) continue;
    const job = jobs[entry.index];
    const lines = job.lines.split('\n');
    if (strip(lines[entry.row] || '') !== entry.text) continue;
    lines[entry.row] = '• ' + strip(notes[key]).replace(/\s*\n\s*/g, ' ');
    jobs[entry.index] = { ...job, lines: lines.join('\n') };
  }
  return { ...d, jobs };
}
export function answered(p: Prompt, notes: Notes) {
  if (notes[p.key]?.trim()) return false;
  const detail = notes[p.entry.id] || '';
  if (p.kind === 'method') return method.test(detail);
  if (p.kind === 'outcome') return result.test(detail + ' ' + (notes[p.entry.id + '-method'] || ''));
  return false;
}
