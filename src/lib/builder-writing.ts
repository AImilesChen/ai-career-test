import type { Draft } from './builder-model';
import { postingWeight, type Plan } from './builder-strategy';
import type { Finding } from './builder-coach';

// Only draw claims from complete statements. A tool list, career target and role catalog are not evidence.
const caveat =
  /\b(?:never|not|no|without|possible|planned|planning|proposed|estimated|projected|would|could|might|aspiring|intend|goal|targeted|expected|learning|hope|aim|aimed|aiming|seeking|didn't|up to|nearly|approximately)\b/i;
const verbs: Record<string, string> = {
  investigating: 'Investigated',
  compiling: 'Compiled',
  routing: 'Routed',
  interviewing: 'Interviewed',
  assessing: 'Assessed',
  administering: 'Administered',
  supervising: 'Supervised',
  automating: 'Automated',
  configuring: 'Configured',
  migrating: 'Migrated',
  restoring: 'Restored',
  troubleshooting: 'Troubleshot',
  streamlining: 'Streamlined',
  onboarding: 'Onboarded',
  validating: 'Validated',
  facilitating: 'Facilitated',
  prioritizing: 'Prioritized',
  delivering: 'Delivered',
  installing: 'Installed',
  leading: 'Led',
  building: 'Built',
  implementing: 'Implemented',
  refactoring: 'Refactored',
  debugging: 'Debugged',
  evaluating: 'Evaluated',
  maintaining: 'Maintained',
  deploying: 'Deployed',
  developing: 'Developed',
  designing: 'Designed',
  testing: 'Tested',
  auditing: 'Audited',
  inspecting: 'Inspected',
  reviewing: 'Reviewed',
  reconciling: 'Reconciled',
  processing: 'Processed',
  preparing: 'Prepared',
  tracking: 'Tracked',
  resolving: 'Resolved',
  answering: 'Answered',
  handling: 'Handled',
  organizing: 'Organized',
  organising: 'Organised',
  optimizing: 'Optimized',
  managing: 'Managed',
  mentoring: 'Mentored',
  coaching: 'Coached',
  scheduling: 'Scheduled',
  training: 'Trained',
  communicating: 'Communicated',
  coordinating: 'Coordinated',
  creating: 'Created',
  researching: 'Researched',
  editing: 'Edited',
  writing: 'Wrote',
  launching: 'Launched',
  conducting: 'Conducted',
  analyzing: 'Analyzed',
  analysing: 'Analysed',
  monitoring: 'Monitored',
  documenting: 'Documented',
  negotiating: 'Negotiated',
  collecting: 'Collected',
  presenting: 'Presented',
  reporting: 'Reported',
  supporting: 'Supported',
  assisting: 'Assisted',
  updating: 'Updated',
  reducing: 'Reduced',
  saving: 'Saved',
  improving: 'Improved',
  increasing: 'Increased',
};
const actionNouns: Record<string, string> = {
  'an analysis of': 'Analyzed',
  'a review of': 'Reviewed',
  'a comparison of': 'Compared',
  'an evaluation of': 'Evaluated',
  'an audit of': 'Audited',
  'an assessment of': 'Assessed',
  'the implementation of': 'Implemented',
  'the development of': 'Developed',
  'a reconciliation of': 'Reconciled',
  'a redesign of': 'Redesigned',
  'the preparation of': 'Prepared',
  'the coordination of': 'Coordinated',
  'the creation of': 'Created',
  'the management of': 'Managed',
  'an investigation of': 'Investigated',
};
const end = (x: string) => x.trim().replace(/([^.!?。！？])$/u, '$1.');
const strip = (x: string) => x.replace(/^\s*[•*-]\s+/, '').trim();
const sent = (x: string) => x.split(/(?<=[.!?])\s+(?=[A-Z])/);
const key = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();
function numbers(s: string) {
  return (
    s
      .match(
        /[$£€]?\d+(?:[.,]\d+)*(?:%|x|\+|k|m)?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million|billion)\b/gi,
      )
      ?.map(key) || []
  );
}
function actor(s: string) {
  return (
    s.match(
      /\b(?:assisting|assisted|helped|helping|supported|supporting|contributed|participated|collaborated|jointly|co-led|team|our|we|they|up to|approximately|nearly|only|estimat\w+|not|never|no|didn't|without|planned|proposed|expected|potential|learning|might|could|would|projected|goal)\b/gi,
    ) || []
  )
    .map((t) => key(t).replace(/^(assist|help|support)ing$/, '$1ed'))
    .sort()
    .join('|');
}
const placeholders =
  /\[(?:insert|add|your |x%|number|amount|metric|company|result)[^\]]*\]|\b(?:TBD|XX%|lorem ipsum)\b|\{\{[^}]+\}\}/i;
export function preservesFacts(original: string, after: string) {
  // Keep quantities attached to units, and keep named tools that the draft actually mentioned.
  const units = (s: string) =>
    (
      s.match(
        /\d+(?:[.,]\d+)?\s*(?:milliseconds?|ms|seconds?|minutes?|hours?|days?|weeks?|months?|years?|kg|gb|tb|users?|staff|customers?|clients?|patients?|orders?|employees?|engineers?|requests?|items?|sites?|stores?|teams?)\b/gi,
      ) || []
    )
      .map(key)
      .join('|');
  const tools = (s: string) =>
    [
      ...new Set(
        (
          s.match(
            /\b(?:Excel|SQL|PostgreSQL|Python|JavaScript|Java|Figma|Salesforce|Tableau|AWS|Power BI|Docker|Kubernetes|React|Go|SAP|Zendesk|Git|Google Sheets|TypeScript|Rust|R)\b/gi,
          ) || []
        ).map(key),
      ),
    ]
      .sort()
      .join('|');
  if (units(original) !== units(after) || tools(original) !== tools(after)) return false;
  const a = numbers(original),
    b = numbers(after);
  if (
    a.join('|') !== b.join('|') ||
    actor(original) !== actor(after) ||
    (!placeholders.test(original) && placeholders.test(after))
  )
    return false;
  const direction = (s: string) =>
    (
      s.match(
        /\b(?:increase[ds]?|increasing|raised|grew|reduc(?:e[ds]?|ing)|cut|lowered|decreased|saved|saving)\b/gi,
      ) || []
    )
      .map((v) => (/increas|rais|grew/i.test(v) ? 'up' : /sav/i.test(v) ? 'saved' : 'down'))
      .sort()
      .join('|');
  return direction(original) === direction(after);
}

// Keep every statement within its original job or project. A time change
// without an explicit cause stays a separate sentence, never "I reduced".
function consolidate(source: string) {
  const compact = source
    .replace(
      /\b([A-Z][a-z]+(?: [a-z]+){0,4}) went from ([\w.%]+(?: [a-z]+)?) to ([\w.%]+(?: [a-z]+)?)\./g,
      (all, k, a, b) => {
        const count = (v: string) =>
          'zero one two three four five six seven eight nine ten eleven twelve'.split(' ').indexOf(v);
        const [start, unit] = a.split(' ');
        const [finish, lastUnit] = b.split(' ');
        const same =
          /^(?:seconds|minutes|hours|days|weeks|months|years)$/.test(unit) && (!lastUnit || lastUnit === unit);
        if (!same) return all;
        const trend =
          count(start) >= 0 && count(finish) >= 0 && count(start) !== count(finish)
            ? count(start) > count(finish)
              ? 'fell'
              : 'rose'
            : 'changed';
        return k + ' ' + trend + ' from ' + a + ' to ' + b + '.';
      },
    )
    .replace(
      /\b(Managed|Supervised|Trained|Coached|Mentored|Onboarded) (?:a group of |a group consisting of )(\d+ [a-z]+)\./g,
      '$1 $2.',
    )
    .replace(
      /\b(Managed|Trained|Supervised|Coached|Mentored) (agents|employees|staff|engineers|representatives)\. \1 (\d+) \2\b/g,
      '$1 $3 $2',
    )
    // A later, specific count can replace the same generic duty.
    .replace(
      / and (trained|coached|mentored|onboarded) new (employees|hires|staff)\. ([^.!?]{1,75}\. )?(Trained|Coached|Mentored|Onboarded) (\d+ new (?:hires|staff|employees))\b/g,
      (all, verb, _, between, action, people) =>
        verb === action.toLowerCase() ? '. ' + (between || '') + action + ' ' + people : all,
    )
    .replace(
      /^Managed (customer support|customer service|sales|warehouse operations|dispatch|logistics|technical support)\. Supervised (\d+) (agents|associates|employees|staff|representatives)\./,
      'Supervised $2 $3 in $1.',
    )
    .replace(
      /^(Managed|Maintained|Administered|Monitored) (databases|systems|services|servers|networks|accounts)\. (?:I )?\1 (\d+ )?([A-Za-z][\w -]{0,36} \2)\./,
      '$1 $3$4.',
    )
    .replace(
      /^(Trained|Coached|Supervised|Mentored|Onboarded) (employees|agents|staff|engineers|hires)\. (\d+) \2\./,
      '$1 $3 $2.',
    )
    .replace(
      /^(Created|Prepared|Built|Designed|Updated|Developed|Maintained) ([^.!?]{2,80})\. (?:The |These )?(?:reports?|dashboards?|guides?|tools?|materials?|documents?) (?:were|was) used by ([^.!?]{2,55})\.$/i,
      (all, verb, object, users) =>
        /\b(?:reports?|dashboards?|guides?|tools?|materials?|documents?)$/i.test(object) &&
        all.toLowerCase().split('. ')[1]?.includes(object.split(' ').at(-1).toLowerCase())
          ? verb + ' ' + object + ' used by ' + users + '.'
          : all,
    )
    .replace(/\. (?:I )?([Uu]sing|[Bb]y|[Ww]ith|[Aa]cross) ([^.!?]{2,76})\./g, (all, prefix, v) =>
      /\b(?:I|they|we|it|she|he|was|were|is|are)\b/i.test(v) ? all : ' ' + prefix.toLowerCase() + ' ' + v + '.',
    );
  return preservesFacts(source, compact) ? compact : source;
}
function concise(raw: string) {
  const original = strip(raw);
  if (!original || caveat.test(original) || !/[A-Za-z]/.test(original)) return original;
  let text = original.replace(
    /^(?:I (?:was|am) |Was )?(?:responsible for |in charge of |my responsibilities included |duties included |tasked with )([a-z]+ing) (.+)$/i,
    (all, gerund, rest) =>
      Object.hasOwn(verbs, gerund.toLowerCase()) && !/\b(?:or|and) \w+ing\b/i.test(rest)
        ? verbs[gerund.toLowerCase()] + ' ' + rest
        : all,
  );
  text = text
    .replace(/^I (?=(?:\w+ed|built|wrote|took|led|ran|made|grew|cut|won|met|sent|drove|gave|taught)\b)/i, '')
    .replace(/^([a-z])/, (v) => v.toUpperCase())
    .replace(/^([a-z]+ing) (.+)$/i, (whole, v, rest) =>
      Object.hasOwn(verbs, v.toLowerCase()) &&
      !/\b(?:and|or) [a-z]+ing\b/i.test(rest) &&
      !/\b(?:is|was|were|has|had|are|went|changed|rose|fell|increased|decreased|dropped|grew|took|became)\b/i.test(
        rest,
      )
        ? verbs[v.toLowerCase()] + ' ' + rest
        : whole,
    )
    .replace(/\bfor the purpose of ([a-z]+ing)\b/gi, 'for $1')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\bon a (daily|weekly|monthly|quarterly|yearly) basis\b/gi, '$1');
  for (const [phrase, verb] of Object.entries(actionNouns)) {
    const match = text.match(/^(?:Performed|Carried out|Completed|Conducted|Was responsible for|Handled) (.+)$/i);
    if (match && match[1].toLowerCase().startsWith(phrase + ' ')) {
      text = verb + ' ' + match[1].slice(phrase.length + 1);
      break;
    }
  }
  return preservesFacts(original, text) ? end(text) : original;
}
export function professionalLine(original: string, proposed: string) {
  if (!preservesFacts(original, proposed)) return { text: original, retained: true };
  const prefix = proposed.match(/^\s*[•*-]\s+/)?.[0] || '';
  if (!/[a-z]/i.test(proposed) || /^(?:https?:|www\.)/i.test(strip(proposed)))
    return { text: proposed, retained: false };
  const sentences = sent(strip(proposed)).map(concise);
  // Only combine method and result when the writer explicitly connected them.
  const result = sentences
    .join(' ')
    .replace(
      /^(.{8,145}[^.!?])\. (?:This|That) (reduced|increased|saved|improved|shortened|lowered) (.{3,95})\.$/i,
      (all, action, verb, impact) =>
        caveat.test(all) || /\b(?:they|team|we)\b/i.test(all) || /[.!?] /.test(action)
          ? all
          : action +
            ', ' +
            (
              {
                reduced: 'reducing',
                increased: 'increasing',
                saved: 'saving',
                improved: 'improving',
                shortened: 'shortening',
                lowered: 'lowering',
              } as Record<string, string>
            )[key(verb)] +
            ' ' +
            impact +
            '.',
    );
  const next = prefix + (caveat.test(result) ? result : consolidate(result));
  return preservesFacts(original, next) ? { text: next, retained: false } : { text: proposed, retained: false };
}

// Convert only explicitly reported work into a professional focus, never an occupation lookup.
const fields: [RegExp, string][] = [
  [/^negotiated\b.*\bcontracts?\b/i,'contract negotiation'],
  [/^(?:managed|tracked|qualified)\b.*\b(?:sales leads|sales pipeline|prospects)\b/i,'sales pipeline work'],
  [/^validated\b.*\b(?:data|records?|datasets?)\b/i,'data validation'],
  [/^managed\b.*\bcampaigns?\b/i,'campaign management'],
  [/^(?:measured|analyzed|compared)\b.*\b(?:engagement|conversion|campaign results)\b/i,'campaign analysis'],
  [/^(?:tracked|monitored)\b.*\b(?:latency|uptime|response time)\b/i,'performance monitoring'],
  [/^(?:cleaned|standardized|deduplicated)\b.*\b(?:data|datasets?|records?)\b/i, 'data cleaning'],
  [
    /^(?:automated\b.*\breport(?:ing|s)?|(?:built|developed|created)\b.*\bautomated reporting)\b/i,
    'automated reporting',
  ],
  [
    /\b(?:maintained|administered|managed|monitored|migrated|configured)\b.*\b(?:databases?|PostgreSQL|MySQL|SQL Server)\b/i,
    'database administration',
  ],
  [
    /\b(?:optimized|tuned|reviewed|analyzed)\b.*\b(?:queries|query plans|indexes|slow SQL)\b/i,
    'query performance',
  ],
  [
    /\b(?:tested|restored|verified|automated|scheduled)\b.*\b(?:backups?|recovery|restores?)\b/i,
    'backup and recovery',
  ],
  [
    /\b(?:supervised|managed|coordinated)\b.*\b(?:customer support|service desk|help desk|support tickets?)\b/i,
    'support operations',
  ],
  [/\b(?:created|developed|wrote|delivered)\b.*\b(?:training|onboarding)\b/i, 'training development'],
  [
    /\b(?:built|created|deployed|developed|implemented|maintained|designed|refactored)\b.*\b(?:apis?|endpoints?|services?|software|backend|applications?)\b/i,
    'software development',
  ],
  [/\b(?:wrote|added|automated|ran|developed)\b.*\b(?:tests?|test suites?|checks?)\b/i, 'software testing'],
  [
    /\b(?:designed|tested|built|revised|created)\b.*\b(?:prototypes?|wireframes?|interfaces?|layouts?)\b/i,
    'interface design',
  ],
  [
    /\b(?:interviewed|surveyed|observed|tested)\b.*\b(?:participants?|users?|students?|customers?)\b/i,
    'user research',
  ],
  [
    /\b(?:ran|launched|managed|planned|coordinated|created)\b.*\b(?:campaigns?|ads?|newsletter|email marketing)\b/i,
    'campaign delivery',
  ],
  [
    /\b(?:reconciled|reviewed|audited|prepared)\b.*\b(?:accounts?|ledger|invoices?|statements?|transactions?)\b/i,
    'financial record review',
  ],
  [
    /\b(?:documented|provided|coordinated|reviewed|managed)\b.*\b(?:patient care|clinical care|discharge plans?|patients?|clinical handoffs?)\b/i,
    'patient care',
  ],
  [
    /\b(?:managed|coordinated|scheduled|tracked|planned)\b.*\b(?:deliveries|delivery|shipments?|inventory|orders?|shifts?|schedules?|dispatch)\b/i,
    'operations coordination',
  ],
  [
    /\b(?:supervised|coached|trained|mentored|onboarded)\b.*\b(?:staff|employees|people|engineers|hires|agents|associates|teammates|representatives)\b/i,
    'staff development',
  ],
  [/\b(?:managed|led|supervised)\b.*\b(?:team|people|staff|agents|employees|engineers)\b/i, 'team leadership'],
  [
    /\b(?:answered|handled|resolved|responded to)\b.*\b(?:requests|cases|questions|complaints|calls|tickets|customers?)\b/i,
    'customer support',
  ],
  [/\b(?:analyzed|analysed|evaluated|compared)\b/i, 'analysis'],
  [/\b(?:created|developed|prepared|built|maintained)\b.*\b(?:reports?|dashboards?)\b/i, 'reporting'],
  [/\b(?:prepared|organized|coordinated|ran)\b.*\b(?:events?|workshops?|meetings?)\b/i, 'event coordination'],
  [
    /\b(?:edited|wrote|published|produced)\b.*\b(?:articles?|guides?|manuals?|copy|documentation)\b/i,
    'editorial work',
  ],
];
export function strengths(lines: string[]) {
  const result = new Map<string, string>();
  for (const raw of lines) {
    const line = strip(raw);
    if (
      caveat.test(line) ||
      /\b(?:assisted|supported|helped|team effort|we|participated|contributed|team members)\b/i.test(line)
    )
      continue;
    for (const [re, name] of fields) if (re.test(line) && !result.has(name)) result.set(name, line);
  }
  return result;
}
// Use the candidate's action and object, keeping each dependent clause attached to its own source.
const actions = new Map(Object.entries(verbs).map(([v, p]) => [p, v]));
for (const [verb, v] of Object.entries({
  Built: 'building',
  Ran: 'running',
  Interviewed: 'interviewing',
  Compared: 'comparing',
  Revised: 'revising',
  Taught: 'teaching',
  Audited: 'auditing',
  Supervised: 'supervising',
  Automated: 'automating',
  Organized: 'organizing',
  Presented: 'presenting',
  Translated: 'translating',
  Advised: 'advising',
  Evaluated: 'evaluating',
  Planned: 'planning',
  Sold: 'selling',
  Recruited: 'recruiting',
  Administered: 'administering',
  Facilitated: 'facilitating',
  Conducted: 'conducting',
  Delivered: 'delivering',
  Repaired: 'repairing',
  Published: 'publishing',
  Designed: 'designing',
  Examined: 'examining',
  Recorded: 'recording',
  Processed: 'processing',
  Inspected: 'inspecting',
  Installed: 'installing',
  Provided: 'providing',
  Worked: 'working',
  Maintained: 'maintaining',
}))
  actions.set(verb, v);

const capitalize = (s: string) => s.replace(/^[a-z]/, (v) => v.toUpperCase());
const qualified = (s: string) =>
  caveat.test(s) ||
  !!actor(s) ||
  /\b(?:shared credit|co-\w+|under supervision|part of|was|were|if|unless|instead of|rather than)\b/i.test(s);

// A short picker label may be subsumed by its own follow-up. Never remove a
// qualifier, named tool or number, or compare claims from separate jobs.
function restated(lead: string, detail: string) {
  const pair = lead.match(
    /^(\w+) (reports|dashboards|datasets|data|prototypes|queries|campaigns|tickets|backups|records|invoices|workshops|templates|tests)\.$/i,
  );
  if (!pair || !key(detail).startsWith(key(pair[1]) + ' ')) return false;
  const object = key(detail).split(/\s+(?:for|with|using|from|to|by|in|on)\s+|[,;](?!\d)/)[0];
  return (
    object.endsWith(' ' + key(pair[2])) ||
    (/^(?:datasets|data)$/i.test(pair[2]) && /\b(?:datasets?|data|records)\b$/.test(object))
  );
}

const startsAction = (s: string) => {
  const first = capitalize(s.split(' ', 1)[0]);
  return (
    (actions.has(first) ||
      /^(Cleaned|Standardized|Corrected|Removed|Deduplicated|Cut|Lowered|Shortened|Reduced|Fixed|Verified)$/.test(
        first,
      )) &&
    /^\w+ (?:and \w+ed )?(?!and |or |by |with |to )\S.{2,}/i.test(s)
  );
};

function actionUnits(sentence: string) {
  const line = sentence.replace(
    /^My work (improved|increased|reduced|cut|saved|lowered|shortened) /i,
    (_, verb) => capitalize(verb) + ' ',
  );
  if (
    line.length < 100 ||
    !startsAction(line) ||
    /\b(?:which|who|where|that|while|after|before|because|when|they|it|them|these|those|this|their|then)\b|[();]/i.test(
      line,
    )
  )
    return [line];
  // Split lists of completed actions only. Keep shared objects ("cleaned and
  // standardized records"), thousands separators and comparisons intact.
  const source = line.replace(/\.$/, '');
  const groups: string[] = [];
  let start = 0;
  for (const boundary of source.matchAll(/, (?:and )?| and /g)) {
    const offset = boundary.index! + boundary[0].length;
    const left = source.slice(start, boundary.index);
    const right = source.slice(offset).split(/, | and /, 1)[0];
    if (!startsAction(left) || !startsAction(right) || (left.length < 32 && right.length < 32)) continue;
    groups.push(capitalize(left));
    start = offset;
  }
  const pending = capitalize(source.slice(start));
  if (!groups.length || !startsAction(pending)) return [line];
  return [...groups, pending].map((s) => {
    const pair = s.split(', ');
    return end(pair.length === 2 && pair.every(startsAction) ? pair.join(' and ') : s);
  });
}

// Keep two explicitly claimed outcomes next to the corresponding actions
// only when both subjects line up in order. Don't infer a causal connector.
const outcomeVerb = /^(?:Improved|Increased|Reduced|Cut|Saved|Lowered|Shortened) .*\d/;
function pairOutcomes(rows: string[]) {
  const last = rows.at(-1);
  if (rows.length < 3 || !last || !outcomeVerb.test(last)) return;
  const results = last
    .split(/ and (?=(?:improved|increased|reduced|cut|saved|lowered|shortened) )/)
    .map(capitalize);
  if (results.length !== 2 || !results.every((s) => outcomeVerb.test(s))) return;
  const tasks = rows.slice(-3, -1);
  if (tasks.some((s) => /\d/.test(s) || sent(s).length !== 1)) return;
  const subjects = (s: string) => new Set(key(s).match(/\b[a-z]{4,}\b/g));
  const overlaps = (task: string, result: string) => {
    const words = subjects(task);
    return [...subjects(result)].some(
      (t) => !/^(?:from|into|over|with|more|than|using|weekly|monthly|daily|time)$/.test(t) && words.has(t),
    );
  };
  if (!tasks.every((s, i) => overlaps(s, results[i]) && !overlaps(s, results[1 - i]))) return;
  rows.splice(-3, 3, ...tasks.map((s, i) => s + ' ' + end(results[i])));
}

export function contributionLines(text: string) {
  if (qualified(text)) return text;
  const statements = sent(strip(text));
  if (statements.length > 1 && restated(statements[0], statements[1])) statements.shift();
  const rows: string[] = [];
  for (const sentence of statements) {
    for (const part of actionUnits(sentence)) {
      if (rows.length && !startsAction(part)) rows[rows.length - 1] += ' ' + part;
      else rows.push(part);
    }
  }
  pairOutcomes(rows);
  const prefix = text.match(/^\s*[•*-]\s+/)?.[0] || (rows.length > 1 ? '• ' : '');
  const next = rows.map((r) => prefix + r).join('\n');
  return preservesFacts(text, next) ? next : text;
}

// Rebuild the lead from one position only. The job description can select
// evidence but can never supply a title, tool, or accomplishment here.
export function contributionProfile(title: string, work: string, plan: Plan) {
  if (plan.stage === 'student' || plan.stage === 'graduate' || !title || qualified(title)) return '';
  const lines = work
    .split('\n')
    .map(strip)
    .filter((line) => !qualified(line) && !/@|https?:\/\//i.test(line))
    .sort((a, b) => postingWeight(b, plan) - postingWeight(a, plan));
  const impact = lines
    .flatMap(sent)
    .find((s) => outcomeVerb.test(s) && s.length <= 128 && !/\b(?:it|these|this|those|their|them)\b/i.test(s));
  if (!impact) return '';
  const focus = [...strengths(lines.flatMap(sent))].slice(0, 2).map(([name, line]) => {
    const tool = line.match(/\b(?:using|with|in) ([A-Za-z][\w+#.-]*(?: [\w+#-]+){0,2})\.$/)?.[1];
    return tool &&
      plan.postingFocus?.some((t) => key(t) === key(tool)) &&
      plan.evidence.some((t) => key(t) === key(tool))
      ? name + ' using ' + tool
      : name;
  });
  if (!focus.length) return '';
  const lead = plan.stage === 'transition' ? 'Experience in ' : title + ' with experience in ';
  return lead + focus.join(' and ') + '. ' + impact;
}

export function activity(text: string) {
  const first = sent(text)[0].replace(/\.$/, '');
  const parts = first.match(/^([A-Z][a-z]+) (.{4,98})$/);
  if (
    !parts ||
    !actions.has(parts[1]) ||
    /[,;]|\b(and|or) (?:\w+ed|led|built|wrote|ran|made|cut|won|grew|took)\b|\b(?:their|it|my|them|our|this|these|those|we|they|I)\b/i.test(
      parts[2],
    )
  )
    return '';
  return actions.get(parts[1]) + ' ' + parts[2];
}
export function impact(text: string) {
  const pair = text.match(
    /^([A-Z][a-z]+) ([^,!?]{4,100}), (reducing|increasing|saving|improving|shortening|lowering) (.{3,110})\.$/,
  );
  if (!pair || !actions.has(pair[1]) || /\b(we|they|our|assisted|helped|supported|and)\b/i.test(pair[2]))
    return '';
  const result = (
    {
      reducing: 'Reduced',
      increasing: 'Increased',
      saving: 'Saved',
      improving: 'Improved',
      shortening: 'Shortened',
      lowering: 'Lowered',
    } as Record<string, string>
  )[pair[3]];
  const rewritten = result + ' ' + pair[4] + ' by ' + actions.get(pair[1]) + ' ' + pair[2] + '.';
  return preservesFacts(text, rewritten) ? rewritten : '';
}
export function profileOptions(d: Draft, plan: Plan, entries: Finding[]) {
  const ranked = entries
    .map((f) => ({ f, text: professionalLine(f.text, f.text).text }))
    .filter(({ text }) => !caveat.test(text) && text.length < 300 && !/@|https?:\/\//i.test(text));
  const projects = ranked.filter((x) => x.f.area === 'projects');
  const student = plan.stage === 'student' && projects.length > 0;
  const changing = plan.stage === 'transition';
  const shortlist = student ? projects : ranked;
  const role = d.jobs.find((j) => j.title.trim() && j.lines.trim())?.title.trim();
  const primary = shortlist.filter((x) => x.f.area === 'work').sort((a, b) => a.f.index - b.f.index)[0];
  const lines = shortlist.filter((x) => !primary || (x.f.area === 'work' && x.f.index === primary.f.index));
  const highlights = strengths(lines.map((x) => x.text));
  const names = [...highlights.keys()].slice(0, 2);
  const focus = names.join(' and ');
  const roleName = primary ? d.jobs[primary.f.index]?.title.trim() : role;
  const education = d.education
    .match(
      /^(?:B\.?Sc\.?|M\.?Sc\.?|BA|MA|Bachelor of [\w ]+|Master of [\w ]+) in ([A-Za-z][A-Za-z &-]{1,42})(?=\s*(?:\||,|\n|$))/i,
    )?.[1]
    .trim();
  const already = d.summary && d.summary.length < 180 && !caveat.test(d.summary) ? end(d.summary) : '';
  const profile =
    student || !primary
      ? 'Project experience in ' + focus
      : changing
        ? 'Experience in ' + focus
        : roleName
          ? roleName + ' with experience in ' + focus
          : 'Experience in ' + focus;
  const options: string[] = [];
  const parts = lines.map((x) => ({ ...x, phrase: activity(x.text) })).filter((x) => x.phrase);
  const distinct = parts.filter((x, i) => parts.findIndex((p) => p.phrase === x.phrase) === i);
  const first = distinct[0];
  const second = distinct.find(
    (x) =>
      x !== first &&
      x.phrase.split(' ')[0] !== first.phrase.split(' ')[0] &&
      x.phrase.length + first.phrase.length <= 172,
  );
  const result = lines.map((x) => impact(x.text)).find(Boolean);
  if (first && (second || result)) {
    const focusText = [first.phrase, second?.phrase].filter(Boolean).join(' and ');
    const study =
      education && !caveat.test(d.education) && !/\b(?:candidate|studying|pursuing)\b/i.test(d.education)
        ? 'Background in ' + education + ' with project experience '
        : 'Project experience ';
    const lead = student || !primary ? study : roleName ? roleName + ' with experience ' : 'Experience ';
    const project = changing && projects.map((x) => activity(x.text)).find(Boolean);
    options.push(
      end(lead + focusText) +
        (result ? ' ' + result : project ? ' ' + end('Project experience includes ' + project) : ''),
    );
  }
  // Pair a verified specialty with a concrete example from the same role.
  // Preserve the full source in work history and keep plans out of highlights.
  const highlightsFromNotes = lines
    .flatMap(({ text, f }) => {
      const units = sent(text);
      if (
        units.length < 2 ||
        units.some((u) => /\b(?:our|team effort|we|they|assisted|contributed|helped|aiming)\b/i.test(u))
      )
        return [];
      return units
        .map((unit, i) => ({
          unit,
          origin: f.id,
          i,
          rank:
            (/\d|from \w+ .*to /.test(unit) ? 6 : 0) +
            Number(!!activity(unit)) * 2 +
            Number(f.measured) +
            (/\b(?:fell|dropped|changed|grew|rose) from .+ to /i.test(unit) ? 4 : 0),
        }))
        .filter(
          ({ unit }) =>
            unit.length <= 148 &&
            (/^(?:[A-Z]\w+ed |Built |Led |Ran |Made |Cut |Wrote )/.test(unit) ||
              /\b(?:fell|dropped|changed|grew|rose) from .+ to /i.test(unit)) &&
            !/\b(?:its|it|this|their|these|those|them|that|the same)\b/i.test(unit),
        );
    })
    .sort((a, b) => b.rank - a.rank);
  if (focus && highlightsFromNotes.length && !result) {
    const strong = highlightsFromNotes[0].unit;
    const complement = highlightsFromNotes.find(
      (p) =>
        p.origin === highlightsFromNotes[0].origin &&
        p.unit !== strong &&
        p.rank >= 6 &&
        strong.length + p.unit.length <= 165,
    );
    const pair = complement
      ? [highlightsFromNotes[0], complement].sort((a, b) => a.i - b.i)
      : [highlightsFromNotes[0]];
    const introText =
      roleName &&
      !student &&
      !changing &&
      primary &&
      focus.startsWith('database administration') &&
      /database administrator/i.test(roleName) &&
      names[1]
        ? roleName + ' with experience in ' + names[1]
        : profile;
    const sentence = end(introText) + ' ' + pair.map((p) => end(p.unit)).join(' ');
    if (sentence.length <= 310) options.unshift(sentence);
  }
  if (!focus && first && !options.length && !/\b(?:my|me|our|their|team effort|we)\b/i.test(first.text)) {
    const lead =
      student || !primary
        ? 'Project experience '
        : roleName && !changing
          ? roleName + ' with experience '
          : 'Experience ';
    options.push(end(lead + first.phrase));
  }
  if (!focus) return options;
  const intro = end(profile);
  const best =
    lines.find((x) => x.f.measured && (!changing || x.f.area === 'work')) ||
    lines.find((x) => x.f.topic === 'People development' && plan.stage === 'lead') ||
    lines[0];
  const subject = best && best.text.length <= 190 ? best.text : '';
  if (subject && !/^(?:we|our|the team|team )/i.test(subject)) {
    const label = changing && best.f.area === 'projects' ? 'Project work: ' : '';
    options.push(intro + ' ' + label + end(subject));
  }
  if (
    education &&
    !caveat.test(d.education) &&
    !/\b(in progress|candidate|studying|pursuing)\b/i.test(d.education) &&
    student
  )
    options.push(
      'Background in ' +
        education +
        ' with project experience in ' +
        focus +
        '.' +
        (subject ? ' ' + end(subject) : ''),
    );
  if (already && !already.toLowerCase().includes(focus))
    options.push(already + ' ' + end('Experience in ' + focus));
  if (!options.length) options.push(intro);
  return [...new Set(options)].filter((o) => o.length <= 440);
}
export function reviewChecks(d: Draft, source: Draft) {
  const results: string[] = [];
  const issues = (msg: string) => {
    if (!results.includes(msg)) results.push(msg);
  };
  if (!d.name.trim()) issues('Add your name before sending.');
  if (!/@|\d[\d ().-]{6,}\d/.test(d.contact)) issues('Add a contact email or phone number.');
  const rows = d.jobs.filter((j) => j.title || j.lines || j.company);
  const body = rows
    .map((j) => j.lines)
    .concat(d.projects)
    .join('\n');
  if (!body.trim()) issues('Describe at least one assignment, project or role.');
  if (rows.some((j) => !j.dates.trim())) issues('Add dates for any role that is missing them.');
  if (rows.some((j) => j.lines && !j.title.trim()))
    issues('Check the job title and employer for each imported role.');
  const seen = new Set<string>();
  for (const line of body.split('\n').map(strip).filter(Boolean)) {
    const k = key(line);
    if (seen.has(k)) issues('A statement appears more than once. Check for duplicate entries.');
    if (line.length > 360) issues('Split long statements into distinct contributions.');
    seen.add(k);
  }
  if (placeholders.test(body + ' ' + d.summary)) issues('Replace draft placeholders with verified details.');
  const evidence = d.jobs
    .map((j) => j.lines)
    .concat(d.projects, d.education, source.summary)
    .join('\n');
  if (numbers(d.summary).some((n) => !numbers(evidence).includes(n)))
    issues('Check the figures in your summary against the selected experience.');
  if (!d.summary.trim() && body.length > 150) issues('Consider a short overview of your strongest work.');
  if (body.length < 110 && body.trim()) issues('Add a specific method, audience or result if you can verify it.');
  return results;
}
