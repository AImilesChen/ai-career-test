import { sectionName } from './ats-document';
import { readJob, software } from './ats-policy';
export type EvidenceState = 'supported' | 'missing_wording' | 'missing_evidence' | 'ambiguous';
type Importance = 'required' | 'preferred' | 'unspecified';
type Kind = 'skill' | 'tenure' | 'degree' | 'credential';
export interface Requirement {
  id: string;
  term: string;
  kind?: Kind;
  importance?: Importance;
}
export interface Evidence {
  requirementId: string;
  spanIds: string[];
  state: EvidenceState;
  rationale: string;
}
type Need = {
  term: string;
  kind: Kind;
  importance: Importance;
  skill?: string;
  years?: number;
  review?: boolean;
  task?: Task;
};
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[’‘]/g, "'")
    .replace(/[‐‑–—]/g, '-')
    .replace(/[ \t]+/g, ' ')
    .trim();
const aliases: Record<string, string[]> = {
  'power bi': ['microsoft power bi', 'powerbi'],
  'sql server': ['microsoft sql server', 'ms sql server', 'mssql'],
  'amazon web services': ['aws', 'amazon web services aws'],
  javascript: ['js'],
  typescript: ['ts'],
  'node.js': ['nodejs'],
  postgresql: ['postgres', 'psql'],
  kubernetes: ['k8s'],
  react: ['react.js', 'reactjs'],
  'microsoft word': ['ms word', 'word'],
  excel: ['microsoft excel', 'ms excel'],
  'pivot tables': ['pivot table', 'pivottable', 'pivottables', 'pivot-table', 'pivot-tables'],
  vlookup: [],
  outlook: ['microsoft outlook'],
  powerpoint: ['microsoft powerpoint'],
  autocad: ['autodesk autocad'],
  revit: ['autodesk revit'],
  quickbooks: ['intuit quickbooks'],
  azure: ['microsoft azure'],
  'azure devops services': ['azure devops', 'microsoft azure devops services'],
  'visual studio': ['microsoft visual studio'],
  'active directory': ['microsoft active directory'],
  'google analytics': ['ga4', 'google analytics 4'],
  sql: ['structured query language'],
  ai: ['artificial intelligence'],
  go: ['golang'],
  'c#': ['c sharp'],
  '.net': ['dotnet'],
  'machine learning': ['ml'],
  'a/b testing': ['a/b tests', 'a/b test', 'a-b testing'],
  'project management professional': ['pmp'],
  'certified public accountant': ['cpa'],
};
const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
const terms = new Map<string, string>();
for (const term of [
  ...software,
  'python',
  'react native',
  'oracle financials',
  'oracle database',
  'java',
  'c++',
  'c',
  'r',
  'rust',
  'redis',
  'terraform',
  'figma',
  'git',
  'docker',
  'sap',
  'tableau',
  'angular',
  'salesforce',
  'hubspot',
  'api',
  'leadership',
  'communication',
  'project management',
  'data analysis',
  'welding',
  'forklift operation',
  'machine maintenance',
  'aws certified solutions architect',
  'aws certified cloud practitioner',
  'certified scrum master',
  'ci/cd',
  'scikit-learn',
  'pl/sql',
  'html',
  'css',
  'excel',
  'adobe after effects',
])
  terms.set(term, term);
for (const [key, words] of Object.entries(aliases)) for (const name of [key, ...words]) terms.set(name, key);
// Vendor names alone and ambiguous prose tokens are not software requirements.
for (const brand of ['microsoft', 'google', 'adobe', 'amazon', 'oracle', 'ibm', 'software']) terms.delete(brand);
const short = /^(c|r|go|ts|js|ai|ml|word|access|project|excel|outlook|react|rust|chef|teams|spark|zoom|swift)$/;
const names = [...terms.keys()].sort((a, b) => b.length - a.length);
const bounded = (names: string[]) =>
  new RegExp('(?<![a-z0-9_+#])(?:' + names.map(escape).join('|') + ')(?![a-z0-9_+#])', 'gi');
const matchKnown = bounded(names);
export function mentions(text: string, extra?: RegExp) {
  const found = new Set<string>();
  const occupied: [number, number][] = [];
  for (const m of text.matchAll(matchKnown)) {
    const key = m[0].toLowerCase();
    if (
      short.test(key) &&
      m[0] === key &&
      !(text === key && !/^(go|word|project|access|teams|chef|c|r)$/.test(key)) &&
      !/^(?:go|r|c|ts|js|ai|ml) (?:programming|language|development|engineer)$/i.test(text)
    )
      continue;
    if (key === 'go' && /^go[ -]to\b/i.test(text.slice(m.index))) continue;
    if (key === 'word' && /^word (?:count|of mouth|limit|choice)/i.test(text.slice(m.index))) continue;
    found.add(terms.get(key)!);
    occupied.push([m.index!, m.index! + m[0].length]);
  }
  if (extra)
    for (const m of text.matchAll(extra)) {
      if (!occupied.some(([a, b]) => m.index! < b && m.index! + m[0].length > a)) found.add(m[0].toLowerCase());
    }
  return found;
}
const generic =
  /^(?:required|preferred|minimum|basic|must|skills?|proficiency|proficient|experience|qualifications?|years?|months?|ability|working|knowledge|demonstrated|familiarity|excellent|strong|team|applicants?|learning|financials|power|bi|developer|software|engineer|business|applications?|services|experience|maintenance|degree|certified|certification|solutions|architect|professional|bachelor|master|senior|position|role|responsibilities|using|company|including|support|operations?|relevant|environment|benefits|ideal|candidate|join|plus|bonus|nice|cloud|reports?|office|project|data|tools|analysis|design|product|development|delivery|able|and|with|who|for|our|you|your|the|are|from|will|technical|organization|provide|related|new|job|help|or|lead)$/;
const contact = /(?:@|https?:\/\/|www\.|linkedin\.com|github\.com|\+?\d[\d ()-]{7,}\d|\b\d{5}(?:-\d{4})?\b)/i;
const heading =
  /^(required|preferred|minimum|mandatory|desired|optional|bonus|nice[ -]to[ -]have|must[ -]have|essential|key|basic)(?: skills?| qualifications?| requirements?)?\b\s*:?/i;
const numbers: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};
const duration = /\b(\d{1,2}(?:\.\d)?|one|two|three|four|five|six|seven|eight|nine|ten)\+?\s*(?:years?|yrs?)\b/i;
const years = (s: string) => {
  const m = s.match(duration)?.[1]?.toLowerCase();
  return m ? (numbers[m] ?? Number(m)) : undefined;
};
const degrees: [string, RegExp][] = [
  ['bachelor', /\b(?:bachelor(?:'s|s)?|b\.?sc|b\.?s\.?|b\.?a\.?|btech)\b/i],
  ['master', /\b(?:master(?:'s|s)?(?: degree| of \w+)?|m\.?sc|m\.?s\.?|mba)\b/i],
  ['doctorate', /\b(?:ph\.?d|doctorate|doctoral degree)\b/i],
  ['associate', /\bassociate(?:'s|s)? (?:degree|of)\b/i],
];
function degree(s: string) {
  if (/\b(scrum master|master data|ms (word|excel|sql|office|access|teams|powerpoint))\b/i.test(s)) return;
  return degrees.find(([, pattern]) => pattern.test(s))?.[0];
}
const creds = new Set([
  'aws certified solutions architect',
  'aws certified cloud practitioner',
  'project management professional',
  'certified public accountant',
  'certified scrum master',
]);
const disputed =
  /\b(?:no|not|never|without|lack(?:s|ing)?|haven't|didn't|don't|unable|zero|neither|cannot|not yet|none)\b/i;
const trainingTerms =
  /\b(?:learning|studying|student|training|planning|pursuing|course(?:work)?|preparing|seeking|hoping|interested|aspiring|beginner|in progress|expected|candidate|expired|pending|scheduled(?!\s+(?:\d+\s+)?(?:shifts?|appointments?|deliveries|meetings?|interviews?|workshops?|crews?|staff)\b)|aiming|introductory|enrolled|working toward|want to learn|familiar with)\b/i;
// In a completed task, "inventory planning" names the business process, not future intent.
function training(text: string) {
  return trainingTerms.test(
    text.replace(
      /\b(?:inventory|capacity|demand|resource|workforce|financial|supply chain|production|strategic|budget|project|shift|lesson) planning\b(?!\s+(?:to|on)\b)/gi,
      '',
    ),
  );
}
const others =
  /\b(?:(?:team|colleagues?|coworkers?|client|customers?|partners?|vendor|others?|they|manager|staff|department|analysts?) (?:who |that |members? )?(?:uses?|using|used|manag\w*|built|develop\w*|works?|has|had|knows?|maintain\w*|owns?|wrote|writ\w*)|by (?:another|other|the|our|my) (?:team|colleague|vendor)|(?:team|colleague|vendor)'s)\b/i;
const action =
  /\b(?:briefed|presented|communicated|explained|reported|forecasted|compiled|advised|assessed|consulted|triaged|facilitated|supervised|assisted|negotiated|audited|coached|counseled|cleaned|cleansed|validated|deduplicated|transformed|queried|reconciled|trained|resolved|tracked|scheduled|coordinated|reviewed|handled|served|repaired|inspected|organized|taught|built|used?|using|implemented|developed|deployed|designed|delivered|managed|led|analy[sz]ed|automated|processed|prepared|produced|created|administered|maintained|released|improved|integrated|launched|reduced|lowered|raised|generated|configured|migrated|wrote|cut|supported|programmed|ran|optimized|operated|shared|tested|debugged|installed|fabricated|performed|documented|earned|obtained|certified)\b/i;

function extractNeeds(job: string, extra: RegExp | undefined, reqs: ReturnType<typeof readJob>['requirements']) {
  const needs = new Map<string, Need>();
  let mode: Importance = 'unspecified',
    skip = false;
  function add(n: Need) {
    const prior = needs.get(n.term);
    if (!prior || n.importance === 'required') {
      if (prior?.importance === n.importance && prior.task && !n.task) n.task = prior.task;
      needs.set(n.term, n);
    }
  }
  for (const raw of job.split(/\n|;\s*|[.!?]\s+(?=[A-Z])|(?=\b(?:preferred|required):)/i)) {
    let s = normalize(raw).replace(/^[-•*]\s*/, '');
    if (!s || contact.test(s)) continue;
    if (/^(?:benefits|what we offer|about us|our benefits|equal opportunity|compensation)\b/i.test(s)) {
      skip = true;
      continue;
    }
    const h = s.match(heading);
    if (h) {
      skip = false;
      mode = /preferred|desired|optional|bonus|nice/i.test(h[1]) ? 'preferred' : 'required';
      s = s.slice(h[0].length).trim();
    } else if (/^(?:qualifications|requirements|responsibilities|what you bring)\b/i.test(s)) {
      skip = false;
      mode = 'required';
    }
    if (skip || !s || /\b(?:not required|no need for|no experience required)\b/i.test(s)) continue;
    const recognized = reqs.find((r) => normalize(r.text).toLowerCase() === s.toLowerCase());
    const importance: Importance = /\b(?:preferred|a plus|nice to have|optional)\b/i.test(s)
      ? 'preferred'
      : /\b(?:must|required|mandatory)\b/i.test(s)
        ? 'required'
        : mode !== 'unspecified'
          ? mode
          : (recognized?.importance ?? mode);
    const d = degree(s),
      minimum = years(s),
      skills = mentions(s, d || minimum !== undefined ? undefined : extra),
      review = /\b(?:or|equivalent)\b/i.test(s);
    if (d)
      add({
        kind: 'degree',
        term: d + ' degree',
        importance,
        review: review || /\b(?:in|of)\s+[a-z]/i.test(s),
      });
    if (minimum !== undefined && (!skills.size || (skills.size > 1 && ![...skills].some((t) => linkedYears(s, t)))))
      add({
        kind: 'tenure',
        term: minimum + ' years of experience',
        importance,
        years: minimum,
        review: true,
      });
    for (const skill of skills) {
      const cert = creds.has(skill) || /\b(certification|certified|certificate|credential|licensed)\b/i.test(s);
      if (cert)
        add({
          kind: 'credential',
          term: creds.has(skill) ? skill : skill + ' certification',
          skill,
          importance,
          review: review || !creds.has(skill),
        });
      else if (minimum !== undefined && (skills.size === 1 || linkedYears(s, skill)))
        add({
          kind: 'tenure',
          term: minimum + ' years of ' + skill,
          skill,
          years: minimum,
          importance,
          review,
        });
      else if (minimum !== undefined) add({ kind: 'skill', term: skill, skill, importance, review: true });
      else add({ kind: 'skill', term: skill, skill, importance, review, task: taskFor(s, skill, extra) });
    }
  }
  return [...needs.values()]
    .sort(
      (a, b) =>
        Number(b.importance === 'required') - Number(a.importance === 'required') ||
        Number(a.importance === 'preferred') - Number(b.importance === 'preferred'),
    )
    .slice(0, 20);
}

// Years may describe a different job. Require a local grammatical connection,
// never add separate spells or transfer a generic employment duration.
function linkedYears(text: string, skill?: string) {
  if (!skill) return;
  const match = duration.exec(text);
  if (!match) return;
  const before = text
    .slice(0, match.index)
    .replace(/\s+(?:for|over|for over|for the last|experience of)\s*$/i, '')
    .trim();
  const after = text
    .slice(match.index + match[0].length)
    .replace(
      /^(?:\s+(?:of|in|using|with|hands-on|professional|working|experience|developing|programming|as)){0,6}\s+/i,
      '',
    );
  const valid = (token: string) => terms.get(token.toLowerCase()) === skill || token.toLowerCase() === skill;
  return (
    before
      .split(' ')
      .slice(-6)
      .some((_, i, parts) => valid(parts.slice(i).join(' '))) ||
    after
      .split(' ')
      .slice(0, 6)
      .some((_, i, parts) =>
        valid(
          parts
            .slice(0, i + 1)
            .join(' ')
            .replace(/[.,;]$/, ''),
        ),
      )
  );
}

// A skills section can include work examples. Require an action at the
// beginning and context beyond the product name, not just a list of tools.
function skillExample(text: string, skill: string) {
  const body = text.replace(/^(?:[-•*]\s*)?(?:I\s+)?/i, '');
  const first = body.split(/\s/, 1)[0];
  if (!action.test(first) || /^(?:use|using|certified|earned|obtained)$/i.test(first)) return false;
  const rest = body.slice(first.length).trim();
  if (/[,;|]/.test(rest) || /\b(?:tools?|software|skills?|technologies)\s*:/i.test(rest)) return false;
  return rest.split(/\s+/).length >= skill.split(/\s+/).length + 1;
}

type Line = { id: string; text: string; section?: string; skills: Set<string> };
function decide(n: Need, id: string, lines: Line[]): Evidence {
  const good: string[] = [],
    uncertain: string[] = [];
  let reason = '',
    denial = false;
  for (const l of lines) {
    const s = l.text;
    if (
      n.skill
        ? !l.skills.has(n.skill)
        : n.kind === 'degree'
          ? degree(s) !== n.term.split(' ')[0]
          : years(s) === undefined
    )
      continue;
    let why = '';
    if (disputed.test(s)) {
      denial = true;
      continue;
    }
    if (training(s)) why = 'Learning, planned work or an unverified qualification is not evidence of completion.';
    else if (
      others.test(s) ||
      /\b(?:another team|other teams?|my colleagues?|partner teams?|their team|vendor)\b/i.test(s)
    )
      why = 'Confirm which work you personally performed.';
    else if (n.kind === 'degree' && n.review && l.section === 'education')
      why =
        'The degree level appears in Education. Check the field of study, completion status and any accepted alternatives in the posting.';
    else if (n.review) why = 'Check the full condition, including alternatives and qualifications.';
    else if (n.kind === 'tenure') {
      const amount = years(s);
      if (
        amount === undefined ||
        amount < n.years! ||
        !linkedYears(s, n.skill) ||
        l.skills.size !== 1 ||
        /\b(?:less than|under|up to|nearly|almost|overall|total)\b|\d+\s*-\s*\d+|\d+\s*(?:years?|yrs?)\b.*\d+\s*(?:years?|yrs?)\b/i.test(
          s,
        )
      )
        why = 'The minimum time using this skill is not established by this line.';
    } else if (n.kind === 'degree' && l.section !== 'education' && !/\b(earned|graduated|awarded|completed)\b/i.test(s))
      why = 'Verify the completed degree in Education.';
    else if (
      n.kind === 'credential' &&
      l.section !== 'certifications' &&
      !/\b(earned|passed|obtained|awarded|hold)\b/i.test(s)
    )
      why = 'Verify that this credential is held and current.';
    else if (
      n.kind === 'skill' &&
      ((l.section === 'skills' && (l.skills.size !== 1 || !skillExample(s, n.skill!))) ||
        !action.test(s) ||
        /\b(?:hope|want|aspire|intend|expect|would like) to\b/i.test(s))
    )
      why = 'Mentioned, but no clear example of using it was found here.';
    if (why) {
      uncertain.push(l.id);
      if (!reason) reason = why;
    } else if (n.task && !n.task.pattern.test(s)) {
      uncertain.push(l.id);
      reason =
        'There is evidence of using this tool, but the posting asks for ' +
        n.task.label +
        '. Confirm this task with a specific example.';
    } else good.push(l.id);
  }
  const result = (state: EvidenceState, rationale: string, spans: string[]): Evidence => ({
    requirementId: id,
    state,
    rationale,
    spanIds: [...new Set(spans)].slice(0, 8),
  });
  if (good.length && !denial)
    return result(
      'supported',
      n.kind === 'skill'
        ? n.task
          ? 'A resume line links this skill to ' + n.task.label + '.'
          : 'A resume line describes using this skill.'
        : 'An explicit statement matches this condition. Verify it before applying.',
      good,
    );
  if (good.length)
    return result('ambiguous', 'Conflicting evidence. Verify your experience before using this claim.', good);
  if (denial && uncertain.length)
    return result(
      'ambiguous',
      'The resume explicitly limits or denies this experience. Review the conflicting mention.',
      uncertain,
    );
  if (uncertain.length) return result('ambiguous', reason, uncertain);
  // Employment dates establish a possible time window only. Never add overlapping roles,
  // infer continuous work, or treat a job's duration as time spent using a tool.
  if (n.kind === 'tenure' && !denial) {
    const dates = lines.filter(
      (l) =>
        l.section === 'experience' &&
        /\b(?:19|20)\d{2}\s*(?:[-–—]|to)\s*(?:(?:[a-z]{3,9}\.?[ ,]+)?(?:19|20)\d{2}|present|current|now)\b/i.test(
          l.text,
        ) &&
        !disputed.test(l.text) &&
        !training(l.text),
    );
    if (dates.length)
      return result(
        'ambiguous',
        'Employment dates were found, but they do not establish how long you did the required work.',
        dates.map((l) => l.id),
      );
  }
  return result(
    'missing_evidence',
    denial
      ? 'The resume explicitly limits or denies this experience.'
      : 'No supporting statement was found. Only add experience you actually have.',
    [],
  );
}

export function matchJobEvidence(resume: string, job: string): { requirements: Requirement[]; evidence: Evidence[] } {
  if (!job.trim()) return { requirements: [], evidence: [] };
  // Preserve section and bullet boundaries, but keep wrapped degree names together.
  job = job.replace(
    /\b(computer|data|information|political|environmental|social|health|applied)[ \t]*\r?\n[ \t]*(sciences?)\b/gi,
    '$1 $2',
  );
  const { candidates, requirements: extracted } = readJob(resume.slice(0, 50_000), job.slice(0, 20_000));
  // The vendor engine can stem optional product terms into ordinary words.
  // Only allow literal, bounded candidates from the original JD, never generated text.
  const confirmedWords = new Set(
    extracted.filter((r) => r.kind === 'skills').flatMap((r) => r.terms.map((t) => t.term)),
  );
  const extraWords = [...candidates]
    .filter(
      (t) =>
        confirmedWords.has(t) &&
        /^[a-z][a-z+#.-]{2,28}$/.test(t) &&
        !generic.test(t) &&
        !terms.has(t) &&
        !/[.~-]$/.test(t),
    )
    .slice(0, 32);
  const extra = extraWords.length ? bounded(extraWords) : undefined;
  const needs = extractNeeds(job, extra, extracted);
  let section: string | undefined;
  const lines: Line[] = [];
  for (const [i, raw] of resume
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .entries()) {
    const text = normalize(raw),
      head = sectionName(text);
    if (head) {
      section = head;
      if (!text.includes(':')) continue;
    }
    // A pair of years can look like a telephone number to the contact filter.
    const datedRole = section === 'experience' && /^(?:19|20)\d{2}\s*-\s*(?:19|20)\d{2}$/.test(text);
    if ((!datedRole && contact.test(text)) || text.length > 700) continue;
    for (const part of evidenceUnits(text)) {
      const skills = mentions(part, extra);
      // Keep the source span. Only link explicit completed actions, never a scheduled future task.
      if (
        /^(?:[•*-]\s*)?(?:I )?scheduled (?:\d+ )?(?:shifts?|appointments?|deliveries|meetings?|interviews?|workshops?|crews?|staff)\b/i.test(
          part,
        )
      )
        skills.add('scheduling');
      if (/^(?:[•*-]\s*)?(?:I )?tracked (?:\d+ )?(?:shipments?|orders?|inventory|deliveries)\b/i.test(part))
        skills.add('tracking');
      lines.push({ id: 'span-' + (i + 1), text: part, section, skills });
    }
  }
  const requirements = needs.map(({ term, kind, importance }, i) => ({
    id: 'req-' + (i + 1),
    term,
    kind,
    importance,
  }));
  return { requirements, evidence: needs.map((n, i) => decide(n, requirements[i].id, lines)) };
}

// Keep source spans stable, but don't borrow a verb or task from another sentence.
function evidenceUnits(line: string) {
  return line
    .split(
      /(?:[.!?]\s+|;\s*|,\s+(?=(?:used|cleaned|created|built|developed|analyzed)\b)|\s+(?:and|but|then)\s+(?=(?:used|cleaned|created|built|developed|analyzed|processed|designed|managed|maintained|validated|led|ran|prepared)\b))/i,
    )
    .filter(Boolean);
}
const tasks = [
  {
    label: 'data cleaning',
    pattern:
      /\b(?:clean(?:ed|ing|se|sed|sing)?|deduplicat(?:e|ed|ing|ion))\b.{0,55}\b(?:data(?:sets?)?|records?|files?|rows?)\b|\bdata\s+(?:cleaning|cleansing|cleanup|deduplication)\b/i,
  },
  { label: 'dashboard development', pattern: /\bdashboards?\b/i },
  { label: 'forecasting', pattern: /\bforecasts?(?:ing|ed)?\b/i },
  { label: 'test automation', pattern: /\b(?:automat(?:e|ed|ing) .{0,24}tests?|test automation)\b/i },
  {
    label: 'data visualization',
    pattern: /\b(?:data visuali[sz]ation|visuali[sz](?:e|ed|ing) .{0,30}data)\b/i,
  },
  { label: 'deployment', pattern: /\bdeploy(?:ed|ing|ments?)?\b/i },
  { label: 'account reconciliation', pattern: /\breconcil(?:e|ed|ing|iation)\b/i },
];
type Task = (typeof tasks)[number];
function taskFor(text: string, skill: string, extra?: RegExp) {
  for (const part of text.split(/,\s*|\s+and\s+/i)) {
    const tools = mentions(part, extra);
    if (tools.size !== 1 || !tools.has(skill)) continue;
    const relevant = tasks.filter((t) => t.pattern.test(part));
    if (relevant.length === 1) return relevant[0];
  }
}
// Return dictionary keys and flags only. No source line or untrusted job term is saved.
export function skillSignals(text: string) {
  const applied = new Set<string>(),
    listed = new Set<string>();
  let section: string | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const head = sectionName(raw);
    if (head) section = head;
    if (!['experience', 'projects', 'skills'].includes(section || '') || raw.length > 700 || contact.test(raw))
      continue;
    for (const s of evidenceUnits(normalize(raw))) {
      for (const key of mentions(s)) {
        if (section === 'skills') listed.add(key);
        if (section !== 'skills' && action.test(s) && !disputed.test(s) && !training(s) && !others.test(s))
          applied.add(key);
      }
    }
  }
  return {
    appliedSkills: [...applied].slice(0, 50),
    listedOnly: [...listed].filter((x) => !applied.has(x)).slice(0, 50),
  };
}
export function workAction(text: string) {
  // Preparing a deliverable can qualify a completed action. Preparing for an exam or future role cannot.
  const context = text.replace(
    /\b(?:when|while) preparing (?:the |a |an )?(?:sales |customer |client |weekly |monthly |project )?(?:quotes?|quotations?|orders?|invoices?|reports?|proposals?|estimates?|presentations?)\b/gi,
    '',
  );
  return (
    (action.test(text) ||
      /^(?:I\s+)?(?:forecast|checked|verified|standardized|standardised|corrected|monitored|compared|removed|fixed)\b/i.test(text)) &&
    !disputed.test(text) && !others.test(text) && !training(context)
  );
}
