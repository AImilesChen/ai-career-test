import { professionalLine, profileOptions, contributionLines, contributionProfile } from './builder-writing';
import { guidedPrompt, sectionFocus, postingWeight, type Plan } from './builder-strategy';
import { readDraft, type Draft } from './builder-model';
import type { Signals } from './builder-guide';
import { groupSkills, rewriteEvidence } from './builder-content';
import { hasMeasuredOutcome } from './resume-writing';
import type { Level } from './builder-path';

export type Notes = Record<string, string>;
type Area = 'projects' | 'work';
export type Finding = {
  next?: string;
  area: Area;
  index: number;
  row: number;
  id: string;
  text: string;
  label: string;
  question: string;
  hint: string;
  origin: string;
  rank: number;
  measured: boolean;
  topic: string;
};
export type LineChoice = { before: string; after: string; evidence: string[]; reason: string };
export type LocalReview = {
  choices: Record<string, LineChoice[]>;
  sources: Record<string, string[]>;
  reasons: Record<string, string>;
  version: Draft;
  summaries: string[];
  enriched?: string;
};
const strip = (s: string) => s.trim().replace(/^(?:[•*-]|\d+[.)])\s+/, '');
const cap = (s: string) => s.replace(/^[a-z]/, (m) => m.toUpperCase());
const dot = (s: string) => s.trim().replace(/([^.!?。！？])$/u, '$1.');
const short = (s: string) => s.trim().replace(/\.$/, '');
const unknown =
  /^(?:none|no|n\/?a|skip|not (?:applicable|sure)|unknown|no (?:result|project|example)|i (?:don't|do not) know|无|不清楚|不知道)[.!。]?$/i;
export function note(s?: string) {
  return (s || '')
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter((v) => v && !unknown.test(v))
    .join('\n');
}
const uncertain =
  /\b(?:not|no|never|might|planned|goal|targets?|targeted|aimed|could have|potential|expected|estimated|up to|projected|would|didn't|hoping|proposed)\b/i;
const flatten = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
function match(s: string, t: string) {
  const term = flatten(t.replace(/^microsoft /i, ''));
  return !!term && (' ' + flatten(s) + ' ').includes(' ' + term + ' ');
}
function weight(s: string, signals: Signals) {
  const keys = [...new Set(signals.priority)];
  // A verified requirement should beat the generic numeric bonus on unrelated work.
  const required =
    !uncertain.test(s) &&
    signals.criteria?.some(
      (c) =>
        c.kind === 'skill' &&
        c.importance === 'required' &&
        c.supported &&
        match(s, c.term) &&
        c.lines.some((line) => flatten(strip(line)) === flatten(strip(s))),
    );
  return (
    (required ? 10 : 0) +
    keys.reduce((score, t) => score + (match(s, t) ? 10 : 0), 0) +
    (signals.criteria || []).filter((c) => c.importance === 'preferred' && c.kind === 'skill' && match(s, c.term))
      .length *
      2
  );
}
const categories = [
  [
    /\b(?:forecast\w*|mode[l]+\w*|predict\w*|estimat\w*)\b/i,
    'Forecasting & modeling',
    'What data and time period did you use?',
    'How did you handle exceptions or check your work?',
  ],
  [
    /\b(?:dashboard\w*|scorecards?|visuali[sz]\w*)\b/i,
    'Reporting & visualization',
    'Who used this and what could they spot?',
    'Include the scale, decision or comparison if known.',
  ],
  [
    /\b(?:present\w*|shar\w*|briefed|communicat\w*|reported|advised)\b/i,
    'Communicating findings',
    'What did you flag and what did the audience do?',
    'Separate what you found from what others decided.',
  ],
  [
    /\b(?:prototype\w*|design\w*|wirefram\w*|usability)\b/i,
    'Product design',
    'What did you design and how did you test it?',
    'What changed after feedback?',
  ],
  [
    /\b(?:test\w*|validat\w*|audit\w*|verif\w*|debug\w*)\b/i,
    'Testing & validation',
    'What did you uncover or correct?',
    'Describe the check and the outcome.',
  ],
  [
    /\b(?:automated|integrated|migrated|deployed|implemented|coded|programmed)\b/i,
    'Implementation',
    'What problem did this solve?',
    'Include the previous process and your technical contribution.',
  ],
  [
    /\b(?:trained|mentored|coached|taught|onboarded)\b/i,
    'Teaching & mentoring',
    'Who did you train and what could they do afterwards?',
    'Add a specific change you observed.',
  ],
  [
    /\b(?:led|coordinated|managed|oversaw|supervised)\b/i,
    'Coordination',
    'What was your own contribution?',
    'Give the scope and distinguish team results from your work.',
  ],
  [
    /\b(?:clients?|customers?|tickets?|inquiries|complaints?)\b/i,
    'Customer work',
    'What customer problem did you help resolve?',
    'Describe how you handled it and the outcome.',
  ],
  [
    /\b(?:analyzed|analysed|researched|investigated|studied|evaluated)\b/i,
    'Analysis',
    'What did you discover and how was it used?',
    'Include how you checked your conclusion.',
  ],
] as const;

export function findings(d: Draft, s: Signals, plan?: Plan) {
  const list: Finding[] = [];
  function collect(str: string, area: Area, index: number, origin: string) {
    const rows = str.split('\n');
    rows.forEach((line, row) => {
      const text = strip(line);
      if (!text) return;
      if (
        !/^\s*[•*-]\s/.test(line) &&
        (area === 'projects' || rows.length > 1) &&
        !/^(?:I |Responsible for |[A-Za-z]+ed |Built |Led |Ran |Made |Wrote |Grew )/i.test(text)
      )
        return;
      const measured =
        !uncertain.test(text) &&
        (hasMeasuredOutcome(text) ||
          (!!plan &&
            !/\b(?:we|team|without|aiming|hope|hypothetical)\b/i.test(text) &&
            /\b(?:reduced|improved|decreased|cut|increased|lowered|shortened)\b[^.!?]{1,90}\bfrom \d+(?:\.\d+)?\s*(?:ms|s|sec|minutes?|hours?|days?|weeks?|%)? to \d+(?:\.\d+)?\s*(?:ms|s|sec|minutes?|hours?|days?|weeks?|%)(?=[.,\s]|$)/i.test(
              text,
            )));
      const cue = plan ? guidedPrompt(plan, text, measured, area === 'projects') : undefined;
      const kind = categories.find(([re]) => re.test(text));
      const label = measured ? 'Measured impact' : kind?.[1] || 'Work delivered';
      const question = measured
        ? 'How did you achieve this result?'
        : kind?.[2] || 'What did you deliver, for whom and to what end?';
      const hint = measured
        ? 'Describe the change and the before / after if known.'
        : kind?.[3] || 'Use a specific example. Numbers are optional.';
      const topic = kind?.[1] || label;
      list.push({
        area,
        index,
        row,
        id: area + '-' + index + '-' + row,
        text,
        label: uncertain.test(text) ? 'Check scope' : (!measured && cue?.label) || label,
        question: uncertain.test(text)
          ? 'What has actually been completed so far?'
          : cue && (cue.label || !kind)
            ? cue.ask
            : question,
        hint: cue?.label ? cue.hint : hint,
        next: cue?.next,
        origin,
        rank: (cue?.score || 0) + weight(text, s) + (measured ? 5 : 0) + (kind ? 1 : 0),
        measured,
        topic,
      });
    });
  }
  d.jobs.forEach((j, i) =>
    collect(j.lines, 'work', i, [j.title, j.company].filter(Boolean).join(' · ') || 'Role ' + (i + 1)),
  );
  collect(d.projects, 'projects', 0, 'Projects');
  return list.sort((a, b) => b.rank - a.rank);
}
export function themes(entries: Finding[]) {
  return [...new Set(entries.filter((x) => !uncertain.test(x.text)).map((x) => x.label))];
}

// Normalize first-person notes without converting a team's work into individual ownership.
function narrative(text: string) {
  const action =
    '(?:[a-z]+ed|built|led|made|found|wrote|took|cut|ran|grew|set|won|drove|gave|sent|sold|taught|read|met)';
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((raw) => {
      let a = strip(raw);
      if (!a) return '';
      if (!uncertain.test(a)) {
        a = a
          .replace(new RegExp('^I (?=' + action + '\\b)', 'i'), '')
          .replace(new RegExp('^In ([^,.!?]{1,48}) I (' + action + ') (.+)$', 'i'), (_, tools, verb, rest) =>
            /^(?:[A-Z][\w+#.-]*(?: and [\w+#.-]+)?)$/.test(tools) &&
            !/\d/.test(tools) &&
            /^(?:Python|R|Excel|SQL|Tableau|Power BI|Figma|JavaScript)\b/i.test(tools)
              ? verb + ' ' + short(rest) + ' using ' + tools + '.'
              : _,
          )
          .replace(
            new RegExp('^For ([^,.!?]{2,55}) I (' + action + ') (.+)$', 'i'),
            (_, part, verb, rest) => 'For ' + part + ', ' + verb + ' ' + rest,
          )
          .replace(/\bmy (?=[\w-]+ (?:findings|recommendations|report)\b)/i, 'the ');
      }
      return dot(cap(a));
    })
    .filter(Boolean)
    .join(' ');
}

function bullet(text: string) {
  const base = narrative(text);
  if (uncertain.test(base)) return base;
  const duty = base.match(/^(?:I was |Was )?(?:responsible for |duties included )(\w+) (.+)$/i);
  if (duty && !/\b(?:and|or)\b/i.test(duty[2])) {
    const verbs = new Map(
      Object.entries({
        building: 'Built',
        leading: 'Led',
        writing: 'Wrote',
        creating: 'Created',
        managing: 'Managed',
        analyzing: 'Analyzed',
        organizing: 'Organized',
        training: 'Trained',
        updating: 'Updated',
        coordinating: 'Coordinated',
        assisting: 'Assisted',
        designing: 'Designed',
        maintaining: 'Maintained',
        developing: 'Developed',
        tracking: 'Tracked',
        handling: 'Handled',
        preparing: 'Prepared',
        testing: 'Tested',
        supporting: 'Supported',
      }),
    );
    const verb = verbs.get(duty[1].toLowerCase());
    if (verb) return verb + ' ' + duty[2];
  }
  const forecast = base.match(
    /^(?:Created|Built|Prepared|Developed) (Excel|Microsoft Excel|SQL|R|Python|Tableau|Power BI|Google Sheets|SAS|Stata) forecasts? for ([^.!?]+)\.$/i,
  );
  if (forecast && /\bplanning\b/i.test(forecast[2]))
    return 'Prepared forecasts for ' + forecast[2] + ' using ' + forecast[1] + '.';
  if (forecast && !/\b(and|or)\b/i.test(forecast[2]))
    return 'Forecasted ' + forecast[2] + ' in ' + forecast[1] + '.';
  const task = base.match(
    /^(?:Performed|Conducted|Completed) (?:an? )?(analysis|review|evaluation|audit|assessment) of ([^.!?]+)\.$/i,
  );
  if (task)
    return (
      (
        {
          analysis: 'Analyzed',
          review: 'Reviewed',
          evaluation: 'Evaluated',
          audit: 'Audited',
          assessment: 'Assessed',
        } as Record<string, string>
      )[task[1].toLowerCase()] +
      ' ' +
      task[2] +
      '.'
    );
  return rewriteEvidence(base);
}

// Emphasize a relevant deliverable without copying any requirement into the resume.
function roleBullet(entry: Finding, signals: Signals) {
  const base = bullet(entry.text);
  if (!weight(entry.text, signals) || uncertain.test(entry.text)) return base;
  const product = base.match(/^Developed (dashboards?|reports?|models?|prototypes?) in (.+?) for ([^.!?]+)\.$/i);
  if (product && !/\b(and|or|but)\b/i.test(product[3]))
    return 'Built ' + product[2] + ' ' + product[1] + ' to support ' + product[3] + '.';
  const forecast = base.match(/^Forecasted (.+?) in ([\w .]+)\.$/);
  if (forecast) return 'Used ' + forecast[2] + ' to prepare forecasts for ' + forecast[1] + '.';
  return base;
}

// Notes and figures are scoped to a single source line. Never merge across records.
function compose(f: Finding, addition: string, level: Level) {
  const main = level === 'Conservative' ? f.text : bullet(f.text);
  if (!addition) return main;
  let extra = narrative(addition);
  if (level === 'Conservative' || uncertain.test(f.text)) return dot(main) + ' ' + extra;
  // Eliminate a restatement of the same activity, but never discard a number or qualification.
  extra = extra.replace(/ (?:Used (?:these|the) [a-z]+ to |I )([a-z]+) ([a-z]+)\.$/i, (all, verb, noun) =>
    match(main, noun) && match(main, verb + 'ed') ? '' : all,
  );
  if (
    /^(across|for|with|using|by|covering|serving)\s+[^.!?]{2,80}\.$/i.test(extra) &&
    !uncertain.test(extra) &&
    !/\bI\b/.test(extra)
  ) {
    const suffix = extra.replace(/^\w+/, (s) => s.toLowerCase());
    if (!match(main, short(suffix))) return short(main) + ' ' + suffix;
    return main;
  }
  const scope = extra.match(/^(?:The |These )?([\w-]+) (?:were|was) used (across [^.!?]+)\. ?(.*)$/i);
  if (scope && match(main, scope[1])) {
    const details = scope[3].replace(
      / to (flag|identify|detect|track|monitor) ([^.!?]+)\. (?:Flagged|Identified|Detected|Tracked|Monitored) ([a-z]+)\.$/i,
      (full, action, object, kind) => (match(object, kind) ? ' to ' + action + ' ' + object + '.' : full),
    );
    const compact = details.replace(
      /^Compared (.+?) with (.+?) to (?:flag|identify|detect) ([^.!?]+)\. (?:Flagged|Identified|Detected) ([a-z]+)\.$/i,
      (_, a, b, object, what) =>
        'Flagged ' + what + ' by comparing ' + a + ' with ' + b + ' to identify ' + object + '.',
    );
    return short(main) + ' ' + scope[2] + '.' + (compact ? ' ' + compact : '');
  }
  const time = extra.match(/^By ([^,.!?]+), ([^.!?]+)\. ?(.*)$/i);
  if (time && /^Forecasted /.test(main) && /\b(?:weeks?|years?|months?)\b/i.test(time[2]))
    return (
      short(main).replace(/ in ([^.!?]+)$/, ' by ' + time[1] + ' in $1') +
      ' using ' +
      time[2] +
      '.' +
      (time[3] ? ' ' + time[3] : '')
    );
  const report = main.match(/^Reported ((?:weekly|monthly|daily) findings) to (.+)\.$/i);
  if (
    report &&
    match(extra, report[2]) &&
    match(extra, report[1]) &&
    /^(Flagged|Identified|Found|Detected|Noticed) /.test(extra)
  )
    return extra;
  if (f.measured) {
    const action = extra.match(/^(?:For ([^,]+), )?([A-Za-z]+ed|Built|Led|Cut|Ran|Made) (.+?)\.(?: (.*))?$/i);
    if (
      action &&
      !uncertain.test(extra) &&
      action[3].length <= 135 &&
      /^(Reduced|Increased|Improved|Lowered|Cut|Saved|Shortened) /.test(f.text)
    ) {
      const lead = cap(action[2]);
      const rest = short(f.text).replace(/ (?:using|with) ([\w+#.]+)$/i, (all, tool) =>
        match(action[3], tool) ? '' : all,
      );
      const times = action[4]?.match(
        /^The [\w -]+ took ([\w.]+) (hours?|minutes?|days?) before and ([\w.]+) \2 after\.$/i,
      );
      const result =
        action[1] &&
        match(rest, action[1].split(' ').at(-1)!) &&
        /^(weekly|monthly|daily) [a-z]+$/i.test(action[1]) &&
        !match(rest, action[1].split(' ')[0])
          ? rest.replace(/^(\w+) /, '$1 ' + action[1].split(' ')[0] + ' ')
          : rest;
      if (times && result !== rest)
        return (
          result.replace(/^(Reduced|Lowered|Shortened) /, 'Cut ') +
          ' (from ' +
          times[1] +
          ' ' +
          times[2] +
          ' to ' +
          times[3] +
          '). ' +
          lead +
          ' ' +
          action[3] +
          '.'
        );
      if (action[1] && result === rest) return dot(main) + ' ' + extra;
      return (
        lead +
        ' ' +
        action[3] +
        ', ' +
        result.replace(
          /^\w+/,
          (v) =>
            (
              ({
                Reduced: 'reducing',
                Increased: 'increasing',
                Improved: 'improving',
                Cut: 'cutting',
                Lowered: 'lowering',
                Saved: 'saving',
                Shortened: 'shortening',
              }) as Record<string, string>
            )[v] || v,
        ) +
        '.' +
        (action[4] ? ' ' + action[4] : '')
      );
    }
  }
  return dot(main) + ' ' + extra;
}

const fields = ['contact', 'education', 'skills', 'certifications', 'other'] as const;
export type Supplement = (typeof fields)[number];
export const extraFields: Record<Supplement, string> = {
  contact: 'Contact or portfolio link',
  education: 'Degree, institution and dates',
  skills: 'Additional skills you use',
  certifications: 'Certification, issuer and date',
  other: 'Awards, languages or other work',
};
export function followUp(f: Finding) {
  if (f.next) return f.next;
  if (f.measured) return 'What were the before and after figures, if known?';
  if (f.topic === 'Communicating findings') return 'Who acted on it, and what did they do?';
  if (f.topic === 'Forecasting & modeling')
    return 'How did you check the assumptions or account for unusual events?';
  if (f.topic === 'Reporting & visualization') return 'How did you identify issues or measure changes?';
  return 'What changed as a result?';
}

export function joinedNote(f: Finding, notes: Notes) {
  return [note(notes[f.id]), note(notes[f.id + '-method']), note(notes[f.id + '-outcome'])]
    .filter(Boolean)
    .join('\n');
}
export function exampleLine(f: Finding, notes: Notes, level: Level) {
  const a = [note(notes[f.id]), note(notes[f.id + '-method'])]
    .filter(Boolean)
    .map(dot)
    .join(' ')
    .replace(/\s*\n\s*/g, ' ');
  const b = note(notes[f.id + '-outcome']).replace(/\s*\n\s*/g, ' ');
  const text = compose(f, a, level);
  const proposal = !b || match(text, b) ? text : dot(text) + ' ' + narrative(b);
  if (level === 'Conservative') return proposal;
  const evidence = [f.text, ...[a, b].filter((v) => v && !match(f.text, v))].map(dot).join(' ');
  return professionalLine(evidence, proposal).text;
}

export function addNotes(d: Draft, entries: Finding[], notes: Notes, level: Level, raw = false) {
  const draft = readDraft(d);
  const jobs = draft.jobs.map((j) => j.lines.split('\n'));
  const projects = draft.projects.split('\n');
  for (const f of entries) {
    const answer = joinedNote(f, notes);
    const rows = f.area === 'work' ? jobs[f.index] : projects;
    if (!answer || strip(rows[f.row]) !== f.text) continue;
    const marker = rows[f.row].match(/^\s*[•*-]\s+/)?.[0] || '';
    // Keep the original action with its own answers, without applying free-copy edits.
    rows[f.row] = raw
      ? [rows[f.row], ...answer.split('\n').map((s) => marker + s)].join('\n')
      : marker + exampleLine(f, notes, level);
  }
  draft.jobs.forEach((j, i) => {
    j.lines = jobs[i].join('\n');
  });
  draft.projects = projects.join('\n');
  for (const key of fields) {
    const extra = note(notes[key]);
    if (extra) draft[key] = [draft[key], extra].filter(Boolean).join('\n');
  }
  const details = ['task', 'method', 'result']
    .flatMap((key) => note(notes['example-' + key]).split('\n'))
    .filter(Boolean);
  const name = note(notes['example-name']);
  if (name && !details.length) throw Error('Describe what you did on the project, or remove the project name.');
  if (details.length) {
    if (!name && draft.projects) throw Error('Name your new project so it stays separate from the existing ones.');
    const block = [
      name,
      ...details.map((line) => {
        if (raw) return '• ' + line;
        const clean = narrative(line);
        const concise =
          level === 'Conservative'
            ? clean
            : clean
                .replace(
                  /\b(Excluded|Removed) ([^.!?]+)\. (Grouped|Sorted|Consolidated|Merged|Filtered) ([^.!?]+)\./g,
                  (_, verb, what, then, rest) =>
                    verb + ' ' + what + ' and ' + then.toLowerCase() + ' ' + rest + '.',
                )
                .replace(
                  /(\bOf [\d,]+ [^.!?]+, [\d,]+ [^.!?]+)\. Recalculated the ([\w -]+ rate) at (\d+(?:\.\d+)?%)\./g,
                  (_, counts, rate, value) => counts + ', a recalculated ' + rate + ' of ' + value + '.',
                );
        return '• ' + concise;
      }),
    ]
      .filter(Boolean)
      .join('\n');
    draft.projects = [draft.projects, block].filter(Boolean).join('\n\n');
  }
  return raw ? draft : readDraft(draft);
}
function credentials(raw: string) {
  const degrees: Record<string, string> = {
    bsc: 'Bachelor of Science',
    msc: 'Master of Science',
    ba: 'Bachelor of Arts',
    ma: 'Master of Arts',
    bba: 'Bachelor of Business Administration',
    mba: 'Master of Business Administration',
  };
  return raw
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(
          /^(B\.?Sc\.?|M\.?Sc\.?|B\.?A\.?|M\.?A\.?|BBA|MBA)(?= in )/i,
          (abbr) => degrees[abbr.toLowerCase().replaceAll('.', '')],
        ),
    )
    .join('\n');
}
function tidy(value: string) {
  return [...new Set(value.split('\n').map((l) => l.trim().replace(/\s*\|\s*/g, ' | ')))].join('\n');
}
// Profile choices draw exclusively from work or project statements. Target titles never become past roles.
function profiles(d: Draft, entries: Finding[], s: Signals) {
  const usable = entries.filter(
    (f) =>
      !uncertain.test(f.text) &&
      f.text.length < 240 &&
      !/\b(?:but|however|if|pending|yet|instead of|unsuccessful)\b/i.test(f.text),
  );
  const job = usable.find((f) => f.area === 'work' && d.jobs[f.index].title);
  const source = job
    ? usable.filter((f) => f.area === 'work' && f.index === job.index)
    : usable.filter((f) => f.area === 'projects');
  const first = source.find((f) => !f.measured);
  const metric = source.find((f) => f.measured);
  const focus = d.summary
    .trim()
    .match(/^([^.!?\n]{2,58}) (?:focused on|specializing in) ([^.!?\n,]{2,70})(?:, [^.!?\n]+)?\.?$/i);
  const heading = job
    ? focus && !uncertain.test(d.summary)
      ? focus[1] + ' focused on ' + focus[2]
      : d.jobs[job.index].title
    : '';
  const opening = heading ? dot(heading) + ' ' : '';
  const options: string[] = [];
  const add = (...parts: string[]) => {
    const summary = opening + parts.filter(Boolean).join(' ');
    if (parts.some(Boolean) && summary.length <= 380 && !options.includes(summary)) options.push(summary);
  };
  const clause = (f?: Finding) => {
    if (!f) return '';
    const text = bullet(f.text);
    const phrase = text.match(
      /^(Built|Developed|Designed|Created|Forecasted|Managed|Prepared|Tested|Analyzed|Coordinated|Implemented|Maintained|Automated|Delivered|Led|Tracked|Wrote|Reported|Reviewed|Handled|Evaluated|Trained|Supported) (.{3,136})\.$/,
    );
    if (!phrase || /\. |, | and [a-z]+ed |; /.test(phrase[2])) return '';
    const verb = (
      {
        Built: 'building',
        Developed: 'developing',
        Designed: 'designing',
        Created: 'creating',
        Forecasted: 'forecasting',
        Managed: 'managing',
        Prepared: 'preparing',
        Tested: 'testing',
        Analyzed: 'analyzing',
        Coordinated: 'coordinating',
        Implemented: 'implementing',
        Maintained: 'maintaining',
        Automated: 'automating',
        Delivered: 'delivering',
        Led: 'leading',
        Tracked: 'tracking',
        Wrote: 'writing',
        Reported: 'reporting',
        Reviewed: 'reviewing',
        Handled: 'handling',
        Evaluated: 'evaluating',
        Trained: 'training',
        Supported: 'supporting',
      } as Record<string, string>
    )[phrase[1]];
    return verb + ' ' + phrase[2];
  };
  const work = source.map(clause).filter(Boolean);
  const lead = work[0] ? (job ? 'Experience ' : 'Project experience ') + work[0] + '.' : '';
  const outcome = metric ? bullet(metric.text) : '';
  const breadth =
    work.length >= 2 ? (job ? 'Experience ' : 'Project experience ') + work.slice(0, 2).join(' and ') + '.' : '';
  const education = d.education.match(
    /^(?:B\.?Sc\.?|M\.?Sc\.?|BA|MA|Bachelor of \w+|Master of \w+) in ([A-Z][a-z ]{2,35})(?=\s*(?:\||,|\n|$))/,
  );
  const direct = source.filter((f) => clause(f)).map((f) => short(bullet(f.text)));
  if (job && focus && direct.length && outcome && !uncertain.test(d.summary)) {
    const industry = focus[2].trim();
    const context =
      education && !/\b(?:pending|ongoing|candidate|expected|in progress|pursuing)\b/i.test(d.education)
        ? ' with a background in ' + education[1].trim().toLowerCase() + ' and a focus on ' + industry
        : ' focused on ' + industry;
    const leadTask = direct[0];
    const secondary = direct[1];
    const describe = (s: string) => s.replace(/^\w+/, (v) => v.toLowerCase());
    const skills =
      secondary && leadTask.length + secondary.length < 135 ? leadTask + ' and ' + describe(secondary) : leadTask;
    const highlight = metric!.text.replace(/^Reduced /, 'Cut ');
    const ordered =
      first && weight(first.text, s) > weight(metric!.text, s)
        ? dot(skills) + ' ' + dot(highlight)
        : dot(highlight) + ' ' + dot(skills);
    const composed = focus[1] + context + '. ' + ordered;
    if (composed.length <= 370) options.push(composed);
  }
  // Prefer the actual job evidence over a generic inventory of tools.
  const priority = source.find((x) => weight(x.text, s) > 0 && clause(x));
  if (job && priority && heading) {
    const claim = clause(priority);
    const who = source.find((f) => f !== priority && f.topic === 'Communicating findings' && !!clause(f));
    const audience = who && priority.topic === 'Reporting & visualization' ? ' and ' + clause(who) : '';
    const background =
      education &&
      priority.topic === 'Forecasting & modeling' &&
      !/\b(?:pending|ongoing|candidate|expected|in progress|pursuing)\b/i.test(d.education)
        ? ' with a background in ' + education[1].trim().toLowerCase()
        : '';
    const identity = background ? d.jobs[job.index].title.trim() + background : heading;
    const profile =
      identity +
      (background ? ' and experience ' : ' with experience ') +
      claim +
      audience +
      '.' +
      (outcome ? ' ' + outcome : '');
    if (profile.length <= 310 && !options.includes(profile)) options.unshift(profile);
  }
  if (lead && outcome) {
    if (first && weight(first.text, s) > weight(metric!.text, s)) add(lead, outcome);
    add(outcome, lead);
  }
  if (breadth) add(breadth);
  if (outcome) add(outcome);
  if (lead) add(lead);
  return options.slice(0, 3);
}

export function localReview(
  selected: Draft,
  filled: Draft,
  initial: Draft,
  signals: Signals,
  entries: Finding[],
  notes: Notes,
  level: Level,
  manual: boolean,
  target: string,
  plan?: Plan,
): LocalReview {
  const choices: Record<string, LineChoice[]> = {};
  const sources: Record<string, string[]> = {};
  const reasons: Record<string, string> = {};
  const version = readDraft(initial);
  if (plan && level !== 'Conservative') version.emphasis = sectionFocus(filled, plan);
  function build(key: string, original: string, updated: string, index: number) {
    const isProject = key === 'projects';
    const rows = original.split('\n');
    const byRow = new Map(
      entries
        .filter((f) => (isProject ? f.area === 'projects' : f.area === 'work' && f.index === index))
        .map((f) => [f.row, f]),
    );
    const next = updated.split('\n').map((value, row) => {
      const entry = byRow.get(row);
      const before = rows[row] ?? '';
      const a = entry && joinedNote(entry, notes);
      const marker = value.match(/^\s*[•*-]\s+/)?.[0];
      const proposal =
        (entry || (!before && marker)) && !a && level !== 'Conservative'
          ? (marker || '') + (entry ? roleBullet(entry, signals) : bullet(value))
          : value;
      const evidence = [before, a || (!before ? value : '')].filter(Boolean);
      const { text, retained } =
        level !== 'Conservative' && (entry || (!before && marker))
          ? professionalLine(
              a
                ? evidence
                    .flatMap((v) => v.split('\n'))
                    .map(dot)
                    .join(' ')
                : evidence.join(' '),
              proposal,
            )
          : { text: proposal, retained: false };
      const after =
        plan && entry && level !== 'Conservative' && !retained && (a || text.length >= 150)
          ? contributionLines(text)
          : text;
      const reason = retained
        ? 'Kept your words to protect scope or figures.'
        : a
          ? 'Uses your answer for this line.'
          : !before
            ? 'Added from your notes.'
            : entry?.measured
              ? 'Keeps the stated result with its method.'
              : entry?.label || 'Original wording';
      return {
        before,
        after,
        reason,
        evidence,
        rank:
          (entry?.rank ?? weight(value, signals)) +
          (plan && a && !uncertain.test(after) ? 10 * postingWeight(after, plan) : 0),
      };
    });
    if (!isProject && !manual && level !== 'Conservative' && next.every((x) => /^\s*[•*-]\s/.test(x.after)))
      next.sort((a, b) => b.rank - a.rank);
    const keep =
      level === 'Advanced' && !isProject && !manual
        ? next.filter((x, i) => !x.after.trim() || next.findIndex((y) => y.after === x.after) === i)
        : next;
    // Never leave an orphan heading behind when the user declines a newly added project.
    if (isProject && note(notes['example-name'])) {
      const pos = original ? rows.length + 1 : 0;
      const count =
        1 +
        ['task', 'method', 'result'].flatMap((k) => note(notes['example-' + k]).split('\n')).filter(Boolean)
          .length;
      const block = keep.slice(pos, pos + count);
      if (block.length === count && block[0].after === note(notes['example-name'])) {
        keep.splice(pos, count, {
          ...block[0],
          after: block.map((x) => x.after).join('\n'),
          evidence: block.flatMap((x) => x.evidence),
          reason: 'New project from your answers.',
        });
      }
    }
    choices[key] = keep;
    sources[key] = keep.flatMap((x) => x.evidence);
    reasons[key] = isProject
      ? 'Separates project work from employment.'
      : keep.some((x) => x.evidence.length > 1)
        ? 'Links your additional context to the work it describes.'
        : manual
          ? 'Keeps the order you selected.'
          : 'Highlights relevant work and specific results.';
    return keep.map((row) => row.after).join('\n');
  }
  version.jobs.forEach((job, i) => {
    job.lines = build('job' + i, selected.jobs[i].lines, filled.jobs[i].lines, i);
  });
  version.projects = build('projects', selected.projects, filled.projects, 0);
  const summaries =
    level === 'Conservative'
      ? []
      : [
          ...new Set([
            ...(plan ? profileOptions(selected, plan, entries) : []),
            ...profiles(selected, entries, signals),
          ]),
        ].slice(0, 3);
  const originalSummary = selected.summary;
  // A short, verified scope belongs with the specific deliverable. Never generalize to other roles.
  const scope = entries.find(
    (f) =>
      f.area === 'work' &&
      joinedNote(f, notes) &&
      !uncertain.test(f.text) &&
      !uncertain.test(joinedNote(f, notes)) &&
      /\bacross (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(joinedNote(f, notes)),
  );
  let enriched: string | undefined;
  if (
    plan &&
    level !== 'Conservative' &&
    (selected.projects !== filled.projects ||
      selected.education !== filled.education ||
      selected.jobs.some((j, i) => j.lines !== filled.jobs[i].lines))
  ) {
    const primary = version.jobs.findIndex((j) => j.lines.trim());
    const job = version.jobs[primary];
    const highlight =
      job &&
      !originalSummary &&
      choices['job' + primary]?.some((c) => c.evidence.length > 1 && c.after.includes('\n'))
        ? contributionProfile(job.title.trim(), job.lines, plan)
        : '';
    const supported = highlight || profileOptions(filled, plan, findings(filled, signals, plan))[0];
    if (supported && !summaries.includes(supported)) {
      enriched = supported;
      summaries.unshift(supported);
    }
  }
  if (!plan && scope && level !== 'Conservative') {
    const scoped = exampleLine(scope, notes, level).split(/(?<=[.!?])\s+/)[0];
    const metric = entries.find((x) => x !== scope && x.area === 'work' && x.index === scope.index && x.measured);
    const lead =
      selected.summary.match(/^([^.!?\n,]{3,90} focused on [^,.!?\n]{3,50})(?:[,.]|$)/i)?.[1] ||
      selected.jobs[scope.index].title;
    if (
      lead &&
      metric &&
      /\bacross\b/i.test(scoped) &&
      scoped.length < 145 &&
      metric.text.length <= 125 &&
      !uncertain.test(lead)
    ) {
      enriched = dot(lead) + ' ' + scoped + ' ' + bullet(metric.text);
      if (!summaries.includes(enriched)) summaries.unshift(enriched);
    }
  }
  version.summary =
    summaries[0] ||
    originalSummary ||
    (!entries.length || entries.every((f) => uncertain.test(f.text)) || level === 'Conservative'
      ? ''
      : initial.summary);
  if (originalSummary && !summaries.includes(originalSummary)) summaries.push(originalSummary);
  sources.summary = [
    originalSummary,
    selected.education,
    ...entries.flatMap((f) => [f.text, joinedNote(f, notes)]),
  ].filter(Boolean);
  reasons.summary = 'Choose a focus based on your experience or keep the original.';
  version.role = target.trim() || selected.role;
  reasons.role = 'Target headline only. Your employment titles stay unchanged.';
  version.contact = tidy(filled.contact);
  version.certifications = tidy(filled.certifications);
  version.other = tidy(filled.other)
    .split('\n')
    .map((v) => (level !== 'Conservative' && /^[•*-] /.test(v) ? '• ' + bullet(v) : v))
    .join('\n');
  version.education = filled.educationEntries ? filled.education : credentials(filled.education);
  version.skills =
    level === 'Conservative'
      ? filled.skills
      : groupSkills(
          filled.skills,
          (t) =>
            weight(t, signals) +
            Number(signals.applied.some((x) => match(x, t))) +
            2 * Number(plan?.evidence.some((x) => match(x, t))),
        );
  for (const field of fields) {
    reasons[field] = {
      contact: 'Keeps your contact details and links.',
      certifications: 'Preserves issuer, credential and dates.',
      education: 'Expands recognized degree names without adding qualifications.',
      skills: 'Groups declared skills and prioritizes those used in your work.',
      other: 'Keeps additional contributions separate from employment.',
    }[field];
    sources[field] = [selected[field], note(notes[field])].filter(Boolean);
  }
  return { version: readDraft(version), sources, choices, summaries, reasons, enriched };
}
