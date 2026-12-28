import { forecastActivity, groupSkills, professionalSummary, rewriteEvidence } from './builder-content';
import { empty, plain, readDraft, type Draft } from './builder-model';
import { hasMeasuredOutcome, inspectWriting } from './resume-writing';

export type Signals = {
  applied: string[];
  listed: string[];
  priority: string[];
  unverified?: string[];
  score?: number;
  criteria?: { term: string; kind: string; importance: string; supported: boolean; reason: string; lines: string[] }[];
  required: number;
  supported: number;
};
export const noSignals: Signals = { applied: [], listed: [], priority: [], required: 0, supported: 0 };
export const newProfile = (role = '') => ({
  name: '',
  role,
  contact: '',
  title: '',
  company: '',
  dates: '',
  task: '',
  tool: '',
  result: '',
  skills: '',
  education: '',
  project: false,
});
export type Profile = ReturnType<typeof newProfile>;
const strip = (s: string) =>
  s
    .trim()
    .replace(/^(?:[•*-]|\d+[.)])\s+/, '')
    .trim();
const sentence = (s: string) =>
  s
    .trim()
    .replace(/^([a-z])/, (m) => m.toUpperCase())
    .replace(/([^.!?。！？])$/u, '$1.');
const norm = (s: string) => s.toLowerCase().trim();
const includesTerm = (line: string, term: string) =>
  (' ' + norm(line).replace(/[^\p{L}\p{N}+#.]+/gu, ' ') + ' ').replace(/\.(?= )/g, '').includes(' ' + norm(term) + ' ');
const list = (s: string) =>
  s
    .split(/[,;\n•|]+/)
    .map((x) => x.trim())
    .filter(Boolean);
const combine = (xs: string[]) =>
  xs.length < 3 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ', and ' + xs.at(-1);
export function fromProfile(p: Profile, theme: Draft['theme']): Draft {
  const d = empty(theme);
  d.name = p.name.trim();
  d.role = p.role.trim();
  d.title = [d.name, d.role].filter(Boolean).join(' – ').slice(0, 100);
  d.contact = p.contact.trim();
  d.education = p.education.trim();
  const skills = list(p.skills);
  if (p.tool.trim() && !skills.some((s) => norm(s) === norm(p.tool))) skills.unshift(p.tool.trim());
  d.skills = skills.join(', ');
  const tasks = p.task.split('\n').map(strip).filter(Boolean);
  if (!d.name || !d.role || !tasks.length) throw Error('Enter your name, target role and at least one task.');
  if (!p.project && !p.title.trim()) throw Error('Add your job title or switch to a project.');
  const lines = tasks
    .map((t, i) => {
      const action = t.replace(
        /^I (?=(?:\w+ed|built|made|wrote|ran|cut|led|taught|grew|drove|sold|won|sent|gave|took)\b)/i,
        '',
      );
      const tool = !i && p.tool.trim() && !includesTerm(action, p.tool) ? ' using ' + p.tool.trim() : '';
      const text = sentence(tool ? action.replace(/\.$/, '') + tool : action);
      return '• ' + text + (!p.project && !i && p.result.trim() ? ' ' + sentence(p.result) : '');
    })
    .join('\n');
  if (p.project)
    d.projects = [p.title.trim(), p.dates.trim(), lines, p.result.trim() ? '• ' + sentence(p.result) : '']
      .filter(Boolean)
      .join('\n');
  else d.jobs = [{ title: p.title.trim(), company: p.company.trim(), dates: p.dates.trim(), lines }];
  return d;
}
export type Prompt = {
  key: string;
  label: string;
  hint: string;
  quote?: string;
  job?: number;
  line?: number;
  topic?: boolean;
};
export function prompts(d: Draft, s: Signals): Prompt[] {
  const questions: Prompt[] = [];
  const entries = d.jobs
    .flatMap((j, job) => j.lines.split('\n').map((text, line) => ({ job, line, quote: strip(text) })))
    .filter((e) => e.quote.length > 4 && e.quote.length < 350);
  const choose = (r: RegExp) => entries.find((e) => r.test(e.quote));
  const briefing = choose(
    /^(?:shared|reported|presented|delivered)\s+(?:(?:weekly|monthly|daily)\s+)?(?:findings|updates?|reports?)\s+(?:with|to|for)\b/i,
  );
  if (briefing)
    questions.push({
      ...briefing,
      key: 'topic',
      label: 'What was the update about?',
      hint: 'Name the subject, e.g. inventory trends',
      topic: true,
    });
  const impact = entries.find(
    (e) => !/[.!?] +[A-Z]/.test(e.quote) && hasMeasuredOutcome(e.quote) && e.quote.split(/\s+/).length < 20,
  );
  if (impact)
    questions.push({
      ...impact,
      key: 'impact',
      label: 'What did you do to achieve this result?',
      hint: 'Add one specific action in a complete sentence.',
    });
  const skill = s.listed.find((v) => s.priority.some((k) => norm(k) === norm(v))) || s.listed[0];
  if (skill) {
    const shown = list(d.skills).find((x) => norm(x) === norm(skill)) || skill;
    questions.push({
      key: 'project',
      label: 'Have a project that used ' + shown + '?',
      hint: 'Describe the task and how you used ' + shown + '. Skip if none.',
    });
  }
  if (!d.role) questions.push({ key: 'role', label: 'Which role are you applying for?', hint: 'Target job title' });
  if (!d.skills)
    questions.push({
      key: 'skills',
      label: 'Which tools or skills have you used?',
      hint: 'Separate your skills with commas',
    });
  if (d.projects && !entries.length && questions.length < 3) {
    const quote = d.projects
      .split('\n')
      .map(strip)
      .find((s) => s.length > 12 && s.length < 180);
    if (quote)
      questions.push({
        key: 'projectResult',
        quote,
        label: 'What did your project produce or demonstrate?',
        hint: 'Describe a deliverable or a result you observed.',
      });
  }
  const known = inspectWriting(plain(d), true);
  const other = entries.find(
    (e) => !questions.some((q) => q.job === e.job && q.line === e.line) && !hasMeasuredOutcome(e.quote),
  );
  if (other && questions.length < 3)
    questions.push({
      ...other,
      key: 'detail',
      label: known.some((x) => x.rule === 'duty')
        ? 'What did you personally deliver?'
        : 'Who used this work and what changed?',
      hint: 'Add a factual sentence. Use a number only if you know it.',
    });
  if (!d.projects && !questions.some((q) => q.key === 'project' || q.key === 'projectResult') && questions.length < 3)
    questions.push({
      key: 'project',
      label: 'Any relevant project to include?',
      hint: 'Describe your contribution and its outcome.',
    });
  if (!d.education && questions.length < 3)
    questions.push({
      key: 'education',
      label: 'What education or training should appear?',
      hint: 'Degree or course, school and dates',
    });
  if (questions.length < 3)
    questions.push({
      key: 'focus',
      label: 'What kind of work do you want to highlight?',
      hint: 'One sentence for your summary',
    });
  if (questions.length < 3)
    questions.push({
      key: 'skills',
      label: 'Any other relevant skills to add?',
      hint: 'List only skills you can demonstrate.',
    });
  return questions.filter((q, i) => questions.findIndex((v) => v.key === q.key) === i);
}
export function supplement(d: Draft, qs: Prompt[], answers: Record<string, string>) {
  const out = { ...d, jobs: d.jobs.map((j) => ({ ...j })) };
  for (const q of qs) {
    const a = answers[q.key]?.trim();
    if (!a || /^(?:no|none|n\/?a|skip|not applicable|no project|unknown|not sure)[.!]?$/i.test(a)) continue;
    if (q.job !== undefined && q.line !== undefined) {
      const lines = out.jobs[q.job].lines.split('\n');
      if (strip(lines[q.line]) !== q.quote) continue;
      lines[q.line] = q.topic
        ? lines[q.line].replace(/\s+(with|to|for)\b/i, (_, word) => ' on ' + a.replace(/[.。]$/, '') + ' ' + word)
        : lines[q.line].trimEnd() + ' ' + sentence(a);
      out.jobs[q.job].lines = lines.join('\n');
    } else if (q.key === 'projectResult' || q.key === 'project')
      out.projects = [out.projects, '• ' + sentence(strip(a))].filter(Boolean).join('\n');
    else if (q.key === 'focus') out.summary = [out.summary, sentence(a)].filter(Boolean).join(' ');
    else if (q.key === 'skills') out.skills = [out.skills, a].filter(Boolean).join(', ');
    else if (q.key === 'role' || q.key === 'education') out[q.key] = a;
  }
  return out;
}
export type Edit = {
  reason?: string;
  key: string;
  title: string;
  before: string;
  after: string;
  apply: (d: Draft) => Draft;
};
function revise(raw: string) {
  const revised = rewriteEvidence(raw);
  if (revised !== raw) return revised;
  return raw.replace(
    /^(\s*(?:[•*-]\s*)?)(?:I (?:was )?)?(?:responsible for |duties included )(managing|building|creating|writing|maintaining|coordinating|designing|leading|developing|analyzing|supporting|handling|organizing|tracking|preparing|assisting) (?!.*\b(?:and|or)\b)/i,
    (v, p: string, a: string) => {
      const verbs: Record<string, string> = {
        managing: 'Managed',
        building: 'Built',
        creating: 'Created',
        writing: 'Wrote',
        maintaining: 'Maintained',
        coordinating: 'Coordinated',
        designing: 'Designed',
        leading: 'Led',
        developing: 'Developed',
        analyzing: 'Analyzed',
        supporting: 'Supported',
        handling: 'Handled',
        organizing: 'Organized',
        tracking: 'Tracked',
        preparing: 'Prepared',
        assisting: 'Assisted',
      };
      return p + verbs[a.toLowerCase()] + ' ';
    },
  );
}
// Extract phrases only from reported work, never from the job posting.
function highlight(line: string): string[] {
  const verbs: Record<string, string> = {
    built: 'building',
    created: 'creating',
    managed: 'managing',
    designed: 'designing',
    coordinated: 'coordinating',
    analyzed: 'analyzing',
    developed: 'developing',
    maintained: 'maintaining',
    led: 'leading',
    prepared: 'preparing',
    wrote: 'writing',
    supported: 'supporting',
    delivered: 'delivering',
    organized: 'organizing',
    automated: 'automating',
    tested: 'testing',
    forecasted: 'forecasting',
    tracked: 'tracking',
  };
  const match = line.match(/^([a-z]+) ([^.!?;\n]{4,68})\.?$/i);
  if (
    !match ||
    !Object.hasOwn(verbs, match[1].toLowerCase()) ||
    /\b(?:never|not|planned|goal|targeted|would|could|might)\b/i.test(line) ||
    hasMeasuredOutcome(line)
  )
    return [];
  const forecast = match[2].match(/^(Excel|Python|Tableau|SQL|R) forecasts for (.+)$/i);
  if (forecast && /^(built|created)$/i.test(match[1])) return [forecastActivity(forecast[1], forecast[2])];
  return [verbs[match[1].toLowerCase()] + ' ' + match[2]];
}
export function propose(base: Draft, filled: Draft, s: Signals, created = false, keepOrder = false): Edit[] {
  const items: Edit[] = [];
  const termWeight = (line: string) =>
    s.priority.reduce(
      (n, key) => n + Number(includesTerm(line, key) || includesTerm(line, key.replace(/^Microsoft /i, ''))),
      0,
    );
  const rank = (line: string) => termWeight(line) * 5 + Number(hasMeasuredOutcome(line)) * 3;
  const patch = (key: 'projects' | 'summary' | 'role' | 'skills' | 'education', title: string, value: string) => {
    if (value && value !== base[key])
      items.push({ key, title, before: base[key], after: value, apply: (d) => ({ ...d, [key]: value }) });
  };
  filled.jobs.forEach((j, i) => {
    const rows = j.lines.split('\n');
    const first = rows.length > 1 && rows.every((x) => /^\s*[•*-]\s+\S/.test(x));
    const orderedRows = first && !keepOrder ? [...rows].sort((a, b) => rank(b) - rank(a)) : rows;
    const updated = orderedRows.map(revise);
    const after = updated.join('\n');
    if (after !== base.jobs[i].lines)
      items.push({
        key: 'job' + i,
        title: 'Experience · ' + (j.company || j.title || 'Role ' + (i + 1)),
        reason: [
          updated[0] !== revise(rows[0])
            ? termWeight(updated[0])
              ? 'Leads with work relevant to the job posting.'
              : 'Puts a measurable result first.'
            : '',
          j.lines !== base.jobs[i].lines ? 'Includes your added details.' : '',
          rows.some((x) => revise(x) !== x) ? 'Uses direct action verbs and keeps your original facts.' : '',
        ]
          .filter(Boolean)
          .join(' '),
        before: base.jobs[i].lines,
        after,
        apply: (d) => ({ ...d, jobs: d.jobs.map((job, k) => (k === i ? { ...job, lines: after } : job)) }),
      });
  });
  const projectRows = filled.projects.split('\n');
  const projectLines = projectRows.map((row) => (/^\s*[•*-]\s+/.test(row) ? revise(row) : row));
  if (!keepOrder && projectLines.length > 1 && projectLines.every((row) => /^\s*[•*-]\s+\S/.test(row)))
    projectLines.sort((a, b) => rank(b) - rank(a));
  patch('projects', 'Add project evidence', projectLines.join('\n'));
  patch('role', 'Target role', filled.role);
  patch(
    'education',
    'Education',
    filled.educationEntries ? filled.education : filled.education
      .replace(/^B\.?Sc\.? in /gm, 'Bachelor of Science in ')
      .replace(/^M\.?Sc\.? in /gm, 'Master of Science in '),
  );
  const skills = list(filled.skills.replace(/^[^:\n]{1,40}?(?::|\s+[—–-])\s+/gm, ''));
  const relevant = (t: string) => termWeight(t) * 2 + Number(s.applied.some((a) => norm(t) === norm(a)));
  const ordered = [...skills].sort((a, b) => relevant(b) - relevant(a));
  patch('skills', 'Skills by category', groupSkills(filled.skills, relevant));
  const evidence = [...base.jobs.map((j) => j.lines), base.projects].join('\n');
  const tools = ordered
    .filter((v) => v.length < 40 && includesTerm(evidence, v) && s.applied.some((a) => norm(a) === norm(v)))
    .slice(0, 3);
  const tasks = evidence
    .split('\n')
    .map(strip)
    .sort((a, b) => termWeight(b) - termWeight(a))
    .flatMap((line) => highlight(line.split(/[.!?]\s+[A-Z]/)[0]));
  const highlights = combine([...new Set(tasks)].slice(0, 2));
  const best = base.jobs
    .flatMap((j) => j.lines.split('\n'))
    .map(strip)
    .filter((x) => x.length <= 160 && hasMeasuredOutcome(x))
    .sort((a, b) => rank(b) - rank(a))[0];
  let summary = filled.summary;
  const rewritten = professionalSummary(base, termWeight, hasMeasuredOutcome);
  if (rewritten && filled.summary === base.summary) summary = rewritten;
  else if (created) {
    const j = filled.jobs[0];
    const about = j.title ? j.title + (j.company ? ' at ' + j.company : '') : filled.role + ' candidate';
    const used = tools.length ? tools : ordered.filter((x) => x.length < 40 && includesTerm(evidence, x)).slice(0, 3);
    summary = highlights
      ? sentence(about + ' with ' + (j.title ? 'experience ' : 'project experience ') + highlights)
      : sentence(
          about +
            (used.length ? ' with ' + (j.title ? 'experience' : 'project experience') + ' using ' + combine(used) : ''),
        );
    if (summary && !used.length && ordered.length)
      summary += ' ' + sentence('Skills include ' + combine(ordered.slice(0, 4)));
  } else if (
    summary.length <= 340 &&
    (summary.length < 145 || !/[.!?] +[A-Z]/.test(summary)) &&
    (!summary ||
      !/\b(?:experience|practical experience) (?:with|building|forecasting|developing|designing|using)/i.test(summary))
  ) {
    if (!summary && base.jobs[0].title)
      summary = sentence(base.jobs[0].title + (base.jobs[0].company ? ' at ' + base.jobs[0].company : ''));
    const missing = tools.filter((v) => !includesTerm(summary, v) && !(best && includesTerm(best, v)));
    const snippets = highlights
      ? [
          summary ? sentence(summary) : '',
          norm(summary).includes(norm(highlights)) ? '' : 'Experience ' + highlights + '.',
        ]
      : [
          summary ? sentence(summary) : '',
          missing.length ? 'Practical experience with ' + combine(missing) + '.' : '',
          best && !norm(summary).includes(norm(best).replace(/\.$/, '')) ? sentence(best) : '',
        ];
    summary = snippets.filter(Boolean).join(' ');
  }
  patch('summary', 'Professional summary', summary);
  for (const e of items) {
    if (e.key === 'skills')
      e.reason = s.priority.length
        ? 'Groups the skills you listed and puts relevant ones first.'
        : 'Groups related skills so a recruiter can scan them together.';
    if (e.key === 'summary') e.reason = 'Connects your background to work you described.';
  }
  return items;
}
export function applyEdits(base: Draft, edits: Edit[], skip: string[] = []) {
  return readDraft(edits.reduce((d, e) => (skip.includes(e.key) ? d : e.apply(d)), base));
}
