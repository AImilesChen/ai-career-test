import type { Draft } from './builder-model';

const groups: [string, RegExp][] = [
  [
    'Data & reporting',
    /^(?:sql|power bi|powerbi|tableau|looker|qlik|ssrs|metabase|dax|data visualization|business intelligence|reporting|google analytics(?: 4)?|ga4)$/i,
  ],
  ['Spreadsheets', /^(?:excel|google sheets|power query|pivot tables?|vlookup|numbers)$/i],
  [
    'Programming',
    /^(?:python|pandas|numpy|r|java|javascript|typescript|swift|golang|go|scala|c(\+\+|#)?|php|rust|ruby|matlab|kotlin|vba|bash)$/i,
  ],
  [
    'Web development',
    /^(?:react(?:\.js)?|vue(?:\.js)?|node\.?js|next\.?js|html5?|css3?|angular|django|tailwind css|express|graphql|rest apis?)$/i,
  ],
  [
    'Data platforms',
    /^(?:postgres(?:ql)?|mysql|bigquery|dbt|mongodb|snowflake|redshift|spark|hadoop|sqlite|sql server|databricks|airflow)$/i,
  ],
  [
    'Cloud & operations',
    /^(?:azure|aws|amazon web services|gcp|google cloud|docker|kubernetes|linux|git|github|jenkins|terraform|ci\/cd)$/i,
  ],
  [
    'Analysis',
    /^(?:a\/b testing|statistics|forecasting|regression|machine learning|experimentation|data analysis|statistical analysis|cohort analysis|predictive modeling)$/i,
  ],
  [
    'Design',
    /^(?:figma|sketch|illustrator|indesign|photoshop|canva|adobe .+|wireframing|prototyping|ux research|user research|usability testing|interaction design|ui design)$/i,
  ],
  [
    'Sales & marketing',
    /^(?:salesforce|hubspot|crm|seo|sem|google ads|meta ads|copywriting|mailchimp|lead generation|market research|email marketing|sales|content marketing)$/i,
  ],
  [
    'Project delivery',
    /^(?:jira|trello|asana|notion|monday\.com|agile|scrum|project management|product management|kanban|confluence|scheduling)$/i,
  ],
  [
    'Database operations',
    /^(?:query tuning|query optimization|database administration|backup (?:and|&) recovery|database migration|indexing|access control)$/i,
  ],
  [
    'People development',
    /^(?:coaching|mentoring|staff training|team leadership|onboarding|training|training development|workforce planning)$/i,
  ],
  [
    'Customer support',
    /^(?:zendesk|freshdesk|intercom|help scout|customer support|ticket management|live chat)$/i,
  ],
  [
    'Clinical practice',
    /^(?:patient education|triage|clinical documentation|medication administration|wound care|patient assessment|care coordination|ehr|emr|epic systems)$/i,
  ],
  [
    'Operations',
    /^(?:logistics|inventory control|inventory management|warehouse management|procurement|dispatch|workforce planning|shift planning|supply chain management)$/i,
  ],
  [
    'Teaching',
    /^(?:lesson planning|curriculum design|curriculum development|classroom management|student assessment|instructional design|moodle|google classroom)$/i,
  ],
  [
    'Finance',
    /^(?:quickbooks|xero|bookkeeping|accounting|financial modeling|budgeting|payroll|financial analysis)$/i,
  ],
  [
    'Collaboration',
    /^(?:mentoring|teamwork|communication|leadership|public speaking|training|customer service|stakeholder management|negotiation|presentation skills|conflict resolution)$/i,
  ],
];
// Only recognized skill labels are eligible as context. Personal fields and arbitrary notes stay local.
export function declaredSkills(raw: string) {
  const names = raw
    .split(/\r?\n/)
    .flatMap((line) => line.replace(/^[^:]{1,40}:\s+/, '').split(/[,;|•]/))
    .map((x) => x.trim())
    .filter(
      (x) =>
        x.length <= 60 &&
        (!/^adobe /i.test(x) ||
          /^adobe (?:illustrator|photoshop|indesign|xd|figma|acrobat|premiere pro|creative (?:suite|cloud)|after effects)$/i.test(
            x,
          )) &&
        groups.some(([, re]) => re.test(x.replace(/^microsoft /i, ''))),
    );
  return [...new Set(names)].slice(0, 32);
}
export function groupSkills(raw: string, relevance: (s: string) => number) {
  if (!raw || /[()]/.test(raw)) return raw;
  const byGroup = new Map<string, string[]>();
  for (const part of raw.split(/\r?\n/)) {
    const pair = part.match(/^([^:\n]{1,40}?)(?::|\s+[—–-])\s+(.+)$/);
    if (!pair && part.includes(':')) return raw;
    for (const skill of (pair ? pair[2] : part)
      .split(/[,;|•]/)
      .map((t) => t.trim())
      .filter(Boolean)) {
      if (skill.length > 60) return raw;
      const name =
        pair?.[1] ||
        groups.find(([, pattern]) => pattern.test(skill.replace(/^microsoft /i, '')))?.[0] ||
        'Other tools & skills';
      const values = byGroup.get(name) || [];
      if (!values.some((v) => v.toLowerCase() === skill.toLowerCase())) values.push(skill);
      byGroup.set(name, values);
    }
  }
  const order = (a: string, b: string) => relevance(b) - relevance(a);
  const entries = [...byGroup].map(([name, values]) => ({ name, values: values.sort(order) }));
  if (!entries.length) return raw;
  if (entries.length === 1 && !/(?::|\s+[—–-])\s/.test(raw)) return entries[0].values.join(', ');
  return entries
    .sort((a, b) => order(a.values[0], b.values[0]))
    .map(({ name, values }) => name + ': ' + values.join(', '))
    .join('\n');
}
const tools =
  'SQL|Excel|Power BI|Tableau|Looker|Python|R|Google Sheets|BigQuery|Figma|Salesforce|JavaScript|Java|Microsoft Excel';
const impact = new RegExp(
  '^(Reduced|Increased|Improved|Cut|Lowered|Shortened) ([^.!?]{2,80}) by (\\d+(?:\\.\\d+)?%) (?:using|with) (' +
    tools +
    ')\\.(.*)$',
  'i',
);
// Planning is the purpose of the forecast, not the variable being forecast.
export function forecastActivity(tool: string, subject: string) {
  return /\bplanning\b/i.test(subject)
    ? 'building ' + tool + ' forecasts for ' + subject
    : 'forecasting ' + subject + ' in ' + tool;
}
const asset = new RegExp(
  '^(?:Built|Created|Developed|Designed) (' +
    tools +
    ') (dashboards?|reports?|models?|forecasts?|prototypes?) for (.{2,80})\\.$',
  'i',
);
const methods: Record<string, string> = {
  reduced: 'cut',
  increased: 'increase',
  improved: 'improve',
  cut: 'cut',
  lowered: 'lower',
  shortened: 'shorten',
};
// Only transform complete action patterns. Keep qualifications, negatives and figures intact.
export function rewriteEvidence(line: string) {
  const m = line.match(/^(\s*(?:(?:[•*-]|\d+[.)])\s+)?)(.*)$/);
  if (
    !m ||
    /\b(?:not|no|never|without|aim|goal|could|would|up to|planned|targeted|expected|estimated|potential|projected)\b/i.test(
      m[2],
    )
  )
    return line;
  const [, prefix, text] = m;
  const result = text.match(impact);
  if (result && !/\b(?:and|or|if|but)\b/i.test(result[2])) {
    const [, verb, what, num, tool, tail] = result;
    return prefix + 'Used ' + tool + ' to ' + methods[verb.toLowerCase()] + ' ' + what + ' by ' + num + '.' + tail;
  }
  const product = text.match(asset);
  if (product && !/\b(?:and|or|but)\b/i.test(product[3])) {
    const [, tool, what, why] = product;
    if (/^forecasts?$/i.test(what)) return prefix + 'Prepared ' + what + ' for ' + why + ' using ' + tool + '.';
    return prefix + 'Developed ' + what + ' in ' + tool + ' for ' + why + '.';
  }
  const update = text.match(/^Shared (weekly|monthly|daily) findings( on [^.!?]{1,110})? with ([^.!?]{1,75})\.$/i);
  if (update) return prefix + 'Reported ' + update[1] + ' findings' + (update[2] || '') + ' to ' + update[3] + '.';
  const via = text.match(
    /^((?:Built|Created|Designed|Managed|Automated|Tracked|Prepared|Analyzed|Tested|Maintained|Reviewed) [^.!?]{3,65}) (?:using|with) ([\w+#.-]+(?: [\w#+-]+)?)\. (Reduced|Increased|Saved|Improved|Cut|Lowered|Shortened) ([^.!?]{3,85})\.$/i,
  );
  if (via && /\d/.test(via[4]) && !/\b(?:and|or)\b/i.test(via[2]))
    return prefix + via[1] + ' using ' + via[2] + ' and ' + via[3].toLowerCase() + ' ' + via[4] + '.';
  return line;
}
const bare = (s: string) => s.trim().replace(/^(?:[•*-]|\d+[.)])\s+/, '');
const subject = (s: string) => s.replace(/[.。]+$/, '').trim();
export function professionalSummary(d: Draft, weight: (str: string) => number, measured: (s: string) => boolean) {
  const work = d.jobs
    .flatMap((j) => j.lines.split('\n'))
    .map(bare)
    .filter(Boolean);
  const proof = work
    .filter(
      (s) =>
        s.length <= 150 &&
        !/\b(?:never|not|no|aim|goal|would|could|planned|projected|expected|targeted)\b/i.test(s),
    )
    .sort((a, b) => weight(b) - weight(a));
  const activities: string[] = [];
  for (const s of proof) {
    const item = s.match(asset);
    if (item && !/\b(?:but|and|or)\b/i.test(item[3])) {
      const phrase = /^forecasts?$/i.test(item[2])
        ? forecastActivity(item[1], item[3])
        : 'building ' + item[1] + ' ' + item[2] + ' for ' + item[3];
      if (!activities.includes(phrase)) activities.push(phrase);
    }
  }
  const job = d.jobs.find((j) => j.title.trim());
  const degree = d.education
    .match(
      /^(?:B\.?Sc\.?|B\.?S\.?|B\.?A\.?|M\.?Sc\.?|M\.?S\.?|Bachelor(?:'s)?(?: of \w+)?|Master(?:'s)?(?: of \w+)?) in ([\p{L} &-]{2,38})(?:\s*[|,\n]|$)/iu,
    )?.[1]
    .trim();
  const focus = d.summary.match(/^(.{2,55}?) (?:focused on|specializing in) ([^.!?\n]{3,100})\.?$/i);
  const best = proof.find(measured);
  const lead = proof.find((s) => weight(s) > 0);
  const title = job?.title.trim();
  const emphasis =
    lead &&
    lead.match(
      /^(?:Developed|Built|Prepared|Created) (dashboards?|reports?|forecasts?|prototypes?) (?:in (.+?) for (.+?)|for (.+?) using (.+?))\.$/i,
    );
  if (lead && emphasis && title && d.summary.length < 360) {
    const [, product, a, b, c, e] = emphasis;
    const focus = (a || e) + ' ' + product + ' for ' + (b || c);
    const basis = d.summary.match(/^(.{2,110}?(?:focused on|specializing in|a focus on) [^.!?\n]{1,110})\./i)?.[1];
    const role = basis || (!d.summary ? title : '');
    if (role && !/\d/.test(role))
      return role + '. Develops ' + focus + '.' + (best && best !== lead ? ' ' + best : '');
  }
  // A summary can be declined separately. All claims here are from the unedited resume.
  if (job && activities.length && focus && !/\d|\b(?:not|never|no)\b/i.test(d.summary)) {
    const domain = focus[2].split(/,| and /)[0].trim();
    const primary = focus[1] + ' focused on ' + domain;
    const ending = degree
      ? '. Background in ' + (/^[A-Z][a-z]+$/.test(degree) ? degree.toLowerCase() : degree) + '.'
      : '.';
    const priority = lead;

    const headline =
      degree && /^[A-Z][a-z]+$/.test(degree)
        ? focus[1] + ' with a background in ' + degree.toLowerCase() + ' and a focus on ' + domain + '.'
        : primary + ending;
    if (priority && priority === best)
      return headline + ' ' + best + ' Additional work includes ' + activities[0] + '.';
    const audience = focus[2].match(/\breporting for ([\w -]+)$/i)?.[1];
    const actions = activities
      .slice(0, 2)
      .map((phrase) => phrase.replace(/^building /, 'builds ').replace(/^forecasting /, 'forecasts '));
    if (audience) actions.push('reports findings to ' + audience);
    const verbs =
      actions.length === 3 ? actions.slice(0, 2).join(', ') + ', and ' + actions[2] : actions.join(' and ');
    return headline + ' ' + verbs[0].toUpperCase() + verbs.slice(1) + '.';
  }
  if (
    title &&
    lead &&
    d.summary.length < 310 &&
    /^(?:Built|Created|Used|Managed|Designed|Developed|Led|Reduced|Cut|Improved|Automated|Prepared|Analyzed|Implemented)\b/.test(
      lead,
    )
  ) {
    const existing = d.summary.trim();
    if (existing && !existing.includes(lead) && !/\badditional work includes\b/i.test(existing))
      return subject(existing) + '. ' + lead;
    if (!existing) return subject(title) + '. ' + lead;
  }
  if (job && !d.summary && activities.length)
    return subject(job.title) + ' with experience ' + activities.slice(0, 2).join(' and ') + '.';
  return '';
}
