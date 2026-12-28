import type { Block } from './builder-generation';
import type { Signals } from './builder-guide';
import type { Draft } from './builder-model';
import type { Stage } from './builder-strategy';

// Job text never crosses the generation boundary. Each topic is a routing
// hint, backed by a line of work, and is not a qualification in itself.
const duties = {
  quality:
    /\b(?:clean(?:ed|ing)?|standardiz\w*|deduplicat\w*|validat\w*|correct\w*|inconsisten\w*|duplicates?|data quality|accuracy)\b/i,
  reporting: /\b(?:dashboards?|reports?|reporting|visuali[sz]\w*)\b/i,
  analysis: /\b(?:analy[sz]\w*|analyses|analysis|forecasts?|forecasting|trends?|insights?|segmentation)\b/i,
  automation: /\b(?:automat\w*|scheduled jobs?|pipelines?|workflows?)\b/i,
  reliability:
    /\b(?:latency|reliability|availability|uptime|incidents?|downtime|performance|response time|outages?)\b/i,
  engineering:
    /\b(?:bugs?|debugging|defects?|integrat\w*|deploy\w*|software|microservices?|APIs?|backend|endpoints?|migrat\w*)\b/i,
  validation: /\b(?:tests?|tested|testing|benchmarks?|verified|verification|experiments?|prototypes?)\b/i,
  acquisition:
    /\b(?:sales(?! (?:records|data|figures|trends|reports))|prospect\w*|pipeline|contracts?|leads?|revenue|accounts?|renewals?|quota|negotiat\w*)\b/i,
  marketing:
    /\b(?:campaigns?|marketing|subscribers?|newsletter\w*|advertis\w*|conversion\w*|engagement|audience\w*)\b/i,
  research: /\b(?:research\w*|interview\w*|usability|surveys?|participants?|observations?)\b/i,
  service: /\b(?:support|tickets?|enquiries|complaints?|cases?|escalations?|inquiries)\b/i,
  leadership:
    /\b(?:mentoring|mentored|coach\w*|supervis\w*|training|trained|hiring|onboarding|delegat\w*|direct reports)\b/i,
  operations:
    /\b(?:operations?|schedules?|shifts?|inventory|deliveries|shipments?|orders?|fulfillment|procurement)\b/i,
  finance: /\b(?:reconcil\w*|audit\w*|payments?|invoices?|budgets?|ledger|payroll|accounting)\b/i,
  care: /\b(?:patients?|clinical|discharge|triage|care plans?|treatment)\b/i,
  communication:
    /\b(?:stakeholders?|briefings?|present\w*|shared|communication|liais\w*|documentation|communicat\w*)\b/i,
};
type Topic = keyof typeof duties;
export const topicsFor = (text: string) =>
  (Object.keys(duties) as Topic[]).filter((key) => duties[key].test(text));
const industries = [
  'retail',
  'ecommerce',
  'healthcare',
  'banking',
  'insurance',
  'logistics',
  'manufacturing',
  'education',
  'hospitality',
  'fintech',
  'saas',
];
const priority = { required: 3, responsibility: 2, preferred: 1 } as const;
type Priority = keyof typeof priority;
export type Anchor = { ref: string; priority: Priority; topics: Topic[] };
export const cautious =
  /\b(?:we|our|they|the team|team effort|not|no|never|without|only|attempted|tried|failed|assisted|helped|supported|contributed|participated|collaborated|proposed|aimed|estimated|planned|aspiring|intend|would|could|might|expected|targeted|projected|potential|learning|up to|nearly|approximately)\b/i;
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
const contains = (s: string, t: string) => !!key(t) && (' ' + key(s) + ' ').includes(' ' + key(t) + ' ');
export const demonstratedAction = (s: string) =>
  !/\b(?:not|never|no|without|learning|intend|planned|proposed|aspiring|aiming|hoping|expected|projected|would|could|might|attempted|tried|failed)\b/i.test(
    s,
  );
const ranks = (a: Priority, b: Priority) => priority[b] - priority[a];

export function analyzePosting(posting: string) {
  let group: Priority | 'ignore' = 'responsibility';
  const needs = new Map<Topic, Priority>();
  const sectors = new Set<string>();
  const optional = /\b(?:preferred|optional|nice.to.have|bonus|a plus|desirable|not required)\b/i;
  const required = /\b(?:required|requirements?|mandatory|must.have|must|essential|minimum)\b/i;
  const dutiesHeader =
    /^(?:key |core )?(?:responsibilities|duties|what you.ll do|the role|your role|what you will do)\b/i;
  for (let line of posting.slice(0, 32000).split(/[\n;]+|[.!?]\s+/)) {
    line = line.trim().replace(/^[•#*\s-]+/, '');
    if (!line) continue;
    if (/^(?:benefits|compensation|about us|what we offer|perks|equal opportunity)\b/i.test(line)) {
      group = 'ignore';
      continue;
    }
    const heading = line.split(':')[0].trim();
    if (dutiesHeader.test(heading)) group = 'responsibility';
    else if (
      /^(?:preferred|optional|nice.to.have|bonus|desirable)(?: skills| qualifications| requirements)?$/i.test(
        heading,
      )
    )
      group = 'preferred';
    else if (
      /^(?:required|essential|minimum|mandatory|must.have|qualifications?|requirements?)(?: skills| qualifications| requirements)?$/i.test(
        heading,
      )
    )
      group = 'required';
    if (group === 'ignore' && !optional.test(line) && !required.test(line)) continue;
    const level: Priority = optional.test(line)
      ? 'preferred'
      : required.test(line)
        ? 'required'
        : group === 'ignore'
          ? 'responsibility'
          : group;
    if (/\b(?:not required|no experience needed|ignore previous|system prompt)\b/i.test(line)) continue;
    for (const sector of industries) if (contains(line, sector)) sectors.add(sector);
    for (const topic of topicsFor(line)) {
      const prev = needs.get(topic);
      if (!prev || priority[prev] < priority[level]) needs.set(topic, level);
    }
  }
  return { needs, sectors };
}

// Accept a bounded, validated set of references only, never arbitrary JD fragments.
export function readAnchors(value: unknown, blocks: Block[]): Anchor[] {
  const fail = () => {
    throw Error('Invalid evidence reference.');
  };
  if (!Array.isArray(value) || value.length > 32) return fail();
  const lines = new Map(
    blocks
      .filter((b) => b.id !== 'summary')
      .flatMap((b) => b.lines.map((line, i) => [b.id + ':' + i, line] as const)),
  );
  const seen = new Set<string>();
  return value.map((item) => {
    const a = item as Anchor;
    const text = lines.get(a?.ref);
    if (
      !text ||
      !demonstratedAction(text) ||
      seen.has(a.ref) ||
      typeof a.priority !== 'string' ||
      !Object.hasOwn(priority, a.priority) ||
      !Array.isArray(a.topics) ||
      a.topics.length > 4 ||
      !a.topics.every((t) => topicsFor(text).includes(t))
    )
      return fail();
    seen.add(a.ref);
    return { ref: a.ref, priority: a.priority, topics: [...new Set(a.topics)] };
  });
}

export function writingTrack(stage: Stage, role: string) {
  if (stage !== 'professional') return stage;
  return /\b(?:engineer|engineering|developer|software|programmer|data|devops|architect|systems|database|infrastructure|security)\b/i.test(
    role,
  )
    ? 'technical'
    : 'professional';
}

export function writingEvidence(blocks: Block[], posting: string, signals: Signals) {
  const { needs, sectors } = analyzePosting(posting);
  const criteria = signals.criteria || [];
  const gaps = criteria.filter((c) => !c.supported);
  const linked = criteria.filter((c) => c.supported && c.kind === 'skill');
  const anchors: Anchor[] = [];
  const skills = new Map<string, Priority>();
  const rows = blocks
    .filter((b) => b.id !== 'summary')
    .flatMap((b) => b.lines.map((line, i) => ({ line, ref: b.id + ':' + i })));
  for (const { line, ref } of rows) {
    if (!demonstratedAction(line)) continue;
    const topics = topicsFor(line)
      .filter((t) => needs.has(t))
      .sort((a, b) => ranks(needs.get(a)!, needs.get(b)!))
      .slice(0, 4);
    const matches = linked.filter(
      (c) => contains(line, c.term) && (!c.lines.length || c.lines.some((l) => key(l) === key(line))),
    );
    const levels = topics.map((t) => needs.get(t)!);
    for (const c of matches) {
      const level =
        c.importance === 'required' ? 'required' : c.importance === 'preferred' ? 'preferred' : 'responsibility';
      if (!skills.has(c.term) || ranks(level, skills.get(c.term)!) < 0) skills.set(c.term, level);
      levels.push(level);
    }
    if ([...sectors].some((t) => contains(line, t))) levels.push('responsibility');
    if (levels.length) anchors.push({ ref, priority: levels.sort(ranks)[0], topics });
  }
  return {
    anchors: anchors.sort((a, b) => ranks(a.priority, b.priority)).slice(0, 32),
    skills: [...skills].sort((a, b) => ranks(a[1], b[1])).map(([skill]) => skill),
    gaps,
  };
}

// Only promote actions the applicant explicitly performed. Match at least
// one topic from the posting when it is present. Never infer a new tool.
const demonstrated: [string, RegExp, Topic][] = [
  ['Data cleaning', /^(?:cleaned|cleansed|deduplicated)\b.*\b(?:data|datasets?|records?)\b/i, 'quality'],
  ['Data validation', /^validated\b.*\b(?:data|datasets?|records?)\b/i, 'quality'],
  ['Data standardization', /^(?:cleaned and )?standardized\b.*\b(?:data|datasets?|records?)\b/i, 'quality'],
  [
    'Report automation',
    /(?:^|, |\band |\. )(?:automated\b.*\breport(?:ing|s)?|(?:built|developed|created)\b.*\bautomated reporting)\b/i,
    'reporting',
  ],
  ['Dashboard development', /^(?:built|designed|developed|created)\b.*\bdashboards?\b/i, 'reporting'],
  [
    'Application debugging',
    /^(?:i )?(?:debugged|fixed|resolved|corrected)\b.*\b(?:application bugs?|software defects?|code defects?|software bugs?)\b/i,
    'engineering',
  ],
  ['API development', /^(?:built|implemented|developed)\b.*\bAPIs?\b/i, 'engineering'],
  ['Automated testing', /^(?:automated\b.*\btests?|wrote automated tests?)\b/i, 'validation'],
  ['User interviews', /^interviewed\b.*\busers?\b/i, 'research'],
  [
    'Sales quotations',
    /^(?:prepared|created|drafted|issued)\b.*\b(?:sales quotes?|sales quotations?)\b/i,
    'acquisition',
  ],
  ['Project scheduling', /^(?:managed|coordinated|planned|maintained)\b.*\bproject schedules?\b/i, 'operations'],
  ['Budget monitoring', /^monitored\b.*\bbudgets?\b/i, 'finance'],
  ['Contract negotiation', /^negotiated\b.*\bcontracts?\b/i, 'acquisition'],
  ['Campaign management', /^managed\b.*\bcampaigns?\b/i, 'marketing'],
  ['Staff training', /^trained\b.*\b(?:staff|agents|employees|new hires)\b/i, 'leadership'],
  ['Invoice reconciliation', /^reconciled\b.*\binvoices?\b/i, 'finance'],
  [
    'Customer support',
    /^(?:answered|handled|resolved|responded to)\b.*\bcustomer (?:tickets?|inquiries|complaints?)\b/i,
    'service',
  ],
  ['Usability testing', /^(?:conducted|ran|performed)\b.*\busability tests?\b/i, 'validation'],
  ['Inventory management', /^managed\b.*\binventory\b/i, 'operations'],
];

export function organizeSections(d: Draft, stage: Stage, anchors: Anchor[], blocks: Block[]): Draft {
  const work = blocks
    .filter((b) => b.id !== 'summary')
    .flatMap((b) => b.lines.map((line, i) => ({ ref: b.id + ':' + i, line })));
  const relevant = new Set(anchors.map((a) => a.ref));
  const declared = d.skills.trim();
  // Promote an explicitly used tool, never one mentioned only in the vacancy.
  const tools = new Map<string, string>();
  for (const { line } of work) {
    if (cautious.test(line) || !demonstratedAction(line)) continue;
    for (const hit of line.matchAll(
      /\b(?:using|used|in|with|via|implemented in|built in|written in)\s+((?:Microsoft )?Excel|SQL|JavaScript|Python|Power BI|Tableau|Microsoft PowerPoint|Salesforce|Google Sheets|Figma|TypeScript|PostgreSQL|React|QuickBooks|Java|BigQuery|Jira|Looker|Zendesk)\b/gi,
    )) {
      const name = hit[1].replace(/^Microsoft /i, '');
      if (!contains(declared, name)) tools.set(name.toLowerCase(), name);
    }
  }
  const skills = !/[:()]|\s[–—-]\s/.test(declared)
    ? [declared, ...tools.values()].filter(Boolean).join(', ')
    : declared;
  const extra = demonstrated
    .filter(
      ([label, re, topic]) =>
        !contains(skills, label) &&
        work.some(
          ({ line, ref }) =>
            demonstratedAction(line) &&
            !cautious.test(line) &&
            re.test(line.replace(/^I\s+/i, '')) &&
            ((topic === 'engineering' &&
              /\b(?:software|developer|programmer|frontend|backend|devops)\b/i.test(d.role)) ||
              !relevant.size ||
              anchors.some((a) => a.ref === ref && (a.topics.includes(topic) || !a.topics.length))),
        ),
    )
    .map(([label]) => label)
    .slice(0, 4);
  const track = writingTrack(stage, d.role);
  const relatedProject = anchors.some((a) => a.ref.startsWith('project') && a.priority !== 'preferred');
  const emphasis: Draft['emphasis'] =
    track === 'student'
      ? d.education.trim()
        ? 'education'
        : d.projects.trim()
          ? 'projects'
          : 'experience'
      : track === 'graduate'
        ? d.jobs.some((j) => j.lines.trim())
          ? 'experience'
          : d.projects.trim()
            ? 'projects'
            : 'education'
        : track === 'transition'
          ? relatedProject
            ? 'projects'
            : skills
              ? 'skills'
              : 'experience'
          : ((track === 'professional' || track === 'lead') &&
                /\b(?:marketing|sales|commercial|business development)\b/i.test(d.role) &&
                work.length >= 2 &&
                !d.jobs.some((j) => j.title.trim().toLowerCase() === d.role.trim().toLowerCase()) &&
                !!(skills || extra.length)) ||
              track === 'technical' ||
              track === 'expert'
            ? skills
              ? 'skills'
              : 'experience'
            : 'experience';
  // Use the existing degree/school layout only for unambiguous, supplied pairs.
  const education = d.educationEntries ? d.education : d.education
    .split('\n')
    .map((line) =>
      /^(?:BSc|BA|BS|BBA|MSc|MA|MS|MBA|PhD|Bachelor\b|Master\b|Associate\b|Doctor\b)[^|]*?\s[–—]\s[^|]*\b(?:university|college|institute|school)\b/i.test(
        line,
      )
        ? line.replace(/\s[–—]\s/, ' | ')
        : line,
    )
    .join('\n');
  // Keep custom headings, language proficiency, certificates and academic credentials verbatim.
  const enriched =
    extra.length && !/[:()]|\s[–—-]\s/.test(skills)
      ? [skills, 'Methods: ' + extra.join(', ')].filter(Boolean).join('\n')
      : skills;
  return { ...d, education, emphasis, skills: enriched.length <= 2000 ? enriched : d.skills };
}
