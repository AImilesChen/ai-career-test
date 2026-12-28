import { writingTrack, topicsFor, demonstratedAction } from './builder-evidence';
import type { GenerationInput } from './builder-generation';
import { activity, impact, preservesFacts, professionalLine, strengths } from './builder-writing';

// Every candidate is anchored to the original input. No title, posting text or
// occupational description is ever used as a source of a claim.
const limited =
  /\b(?:we|our|they|not|never|no|only|without|estimated|up to|approximately|nearly|possible|potential|planned|proposed|aim(?:ed|ing)?|expected|projected|goal|hoping|aspiring|might|could|would|assisted|helped|supported|participated|contributed|collaborated|team effort|in progress|learning|intend|targeted|seeking)\b/i;
const result =
  /\b(?:increas(?:ed|ing)|reduc(?:ed|ing)|cut|raised|grew|lowered|saved|saving|shortened|improved|decreased)\b/i;
const leader =
  /^(?:Led|Managed|Supervised|Mentored|Coached|Trained|Onboarded|Directed)\b[^.!?]*\b(?:team|teams|staff|agents|employees|hires|engineers|people|analysts|developers|reps)\b/i;
const words = (s: string) =>
  s
    .toLowerCase()
    .match(/[\p{L}\d+#]+/gu)
    ?.map((t) => (t.length > 4 ? t.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') : t)) || [];
function clean(s: string) {
  return ' ' + words(s).join(' ') + ' ';
}

// Only transform a single explicit action. Leave purposes, dependencies,
// coordinated verbs and team/qualified results intact.
const verbs: Record<string, string> = {
  build: 'Built',
  create: 'Created',
  design: 'Designed',
  analyze: 'Analyzed',
  review: 'Reviewed',
  test: 'Tested',
  track: 'Tracked',
  automate: 'Automated',
  manage: 'Managed',
  prepare: 'Prepared',
  monitor: 'Monitored',
  document: 'Documented',
  reconcile: 'Reconciled',
  forecast: 'Forecasted',
  validate: 'Validated',
  standardize: 'Standardized',
  clean: 'Cleaned',
  remove: 'Removed',
  interview: 'Interviewed',
  resolve: 'Resolved',
  implement: 'Implemented',
  develop: 'Developed',
  segment: 'Segmented',
  visualize: 'Visualized',
  compare: 'Compared',
  audit: 'Audited',
  process: 'Processed',
  schedule: 'Scheduled',
  measure: 'Measured',
  verify: 'Verified',
  coordinate: 'Coordinated',
  integrate: 'Integrated',
  evaluate: 'Evaluated',
  migrate: 'Migrated',
};
function directAction(text: string) {
  const m = text.match(/^(?:Used|Utilized|Leveraged) ([\w.+#/-]+(?: [\w.+#/-]+){0,2}) to ([a-z]+) ([^.;!?]+)\.$/i);
  if (
    m &&
    Object.hasOwn(verbs, m[2].toLowerCase()) &&
    /[A-Z]/.test(m[1]) &&
    !/\b(and|or|by|using|with|attempt|try)\b/i.test(m[1] + ' ' + m[3])
  )
    return verbs[m[2].toLowerCase()] + ' ' + m[3] + ' using ' + m[1] + '.';
  const nouns: Record<string, string> = {
    review: 'Reviewed',
    analysis: 'Analyzed',
    audit: 'Audited',
    comparison: 'Compared',
    validation: 'Validated',
    implementation: 'Implemented',
    evaluation: 'Evaluated',
    migration: 'Migrated',
    development: 'Developed',
    optimization: 'Optimized',
    verification: 'Verified',
    testing: 'Tested',
    coordination: 'Coordinated',
    preparation: 'Prepared',
    reconciliation: 'Reconciled',
    standardization: 'Standardized',
    monitoring: 'Monitored',
  };
  return text.replace(
    /^(?:Performed|Conducted|Carried out|Completed) (?:a |an |the )?([a-z]+) of ([^.!?;]+)\.$/i,
    (all, noun, object) =>
      Object.hasOwn(nouns, noun.toLowerCase()) && !/\b(?:and|or)\b/i.test(object)
        ? nouns[noun.toLowerCase()] + ' ' + object + '.'
        : all,
  );
}
// Coordinate actions in one bullet without adding causality or changing the actor.
function joinActions(source: string) {
  const parts = source.split(/(?<=[.])\s+/);
  if (
    parts.length !== 2 ||
    source.length > 175 ||
    /\b(?:team|our|together|jointly|assisted|clients?|they|their|we|co-led|after|before|then|later|previously)\b/i.test(
      source,
    )
  )
    return source;
  const [task, change] = parts;
  if (
    !/^(?:Developed|Built|Created|Introduced|Prepared|Automated|Removed|Corrected|Implemented|Revised|Led|Tested|Analyzed|Standardized|Updated|Redesigned|Validated|Resolved|Trained|Designed) /.test(
      task,
    ) ||
    !/^(?:Reduced|Cut|Increased|Improved|Saved|Shortened|Lowered|Raised|Grew) /.test(change) ||
    !/\d/.test(change) ||
    /[,;]|\b(?:to|by|using|for|which|that|with|or)\b/i.test(task)
  )
    return source;
  const verb = change[0].toLowerCase() + change.slice(1);
  const stem = task.slice(0, -1);
  if (!stem.includes(' and ')) return stem + ' and ' + verb;
  if (/^[^,]+ and (?:corrected|removed|updated|validated|standardized|reviewed|tested|revised) [^.]+$/.test(stem))
    return stem.replace(' and ', ', ') + ', and ' + verb;
  return source;
}
export function editorialLine(source: string) {
  if (!demonstratedAction(source) || limited.test(source) || source.length > 420) return source;
  const action = directAction(professionalLine(source, source).text);
  const better = impact(action) || joinActions(action);
  return preservesFacts(source, better) ? better : source;
}

const writingNotes = {
  student: 'Lead with a project artifact, your contribution and how it was tested. Preserve academic context.',
  graduate:
    'Show concrete internship deliverables first where available. Distinguish an internship from coursework and full-time employment.',
  transition:
    'Connect prior methods to the target through demonstrated transferable tasks. Identify project work separately and never call the target a held position.',
  professional:
    'Emphasize the most relevant deliverable, method, scale and observed change. Retain industry context only when evidenced.',
  technical:
    'Identify the implemented system, technical constraint, tools and verification. Keep benchmarks tied to the stated environment and units.',
  expert:
    'Show the constraints, decisions, trade-offs and verification behind specialist work. Do not imply leadership from seniority.',
  lead: 'Separate individual decisions and team contributions. Preserve the exact scope of supervision and attribute shared results to the team.',
};

export function editorialBrief(input: GenerationInput) {
  const track = writingTrack(input.stage || 'professional', input.target);
  const anchors = new Map(input.anchors?.map((a) => [a.ref, a]));
  const focus = [...new Set(input.focus.map(clean).filter((t) => t.trim()))];
  const target = words(input.target).filter(
    (w) =>
      w.length > 3 &&
      ![
        'senior',
        'entry',
        'junior',
        'lead',
        'manager',
        'engineer',
        'specialist',
        'analyst',
        'coordinator',
      ].includes(w),
  );
  const roleTopics = new Set(topicsFor(input.target));
  if (/\b(?:developer|programmer|frontend|backend|devops|full.stack)\b/i.test(input.target))
    roleTopics.add('engineering');
  if (/\b(?:accountant|bookkeeper|auditor)\b/i.test(input.target)) roleTopics.add('finance');
  if (/\b(?:nurse|physician|medical)\b/i.test(input.target)) roleTopics.add('care');
  if (/\bcustomer service\b/i.test(input.target)) roleTopics.add('service');
  const groups = input.blocks
    .filter((b) => b.id !== 'summary')
    .map(({ id, lines }) => {
      const project = id.startsWith('project');
      const ranked = lines.map((line, i) => {
        const text = editorialLine(line),
          normalized = clean(line);
        const matches = focus.filter((t) => normalized.includes(t)).length;
        const title = target.some((t) => normalized.includes(' ' + t + ' '));
        const constrained =
          !demonstratedAction(line) ||
          limited.test(line) ||
          /\b(?:the team|jointly|co-led|assisting|supporting|helping)\b/i.test(line);
        const anchor = anchors.get(id + ':' + i);
        const topics = topicsFor(line);
        const roleEvidence = topics.some((t) => roleTopics.has(t));
        const proofTypes = [
          /\b(?:using|with|via|through|by \w+ing)\b/i.test(line) && 'method',
          /\b(?:across|over|more than|\d[\d,]*\s+(?:records?|teams?|customers?|users?|agents?|sites?|orders?))\b/i.test(
            line,
          ) && 'scale',
          /\b(?:from \d|by \d|saved \d|increased|reduced|improved|grew)\b/i.test(line) && 'outcome',
          /\b(?:for|to)\s+(?:the |a )?[\w -]{0,38}\b(?:users?|teams?|managers?|customers?|patients?|clients?|employees?)\b/i.test(
            line,
          ) && 'audience',
          /\b(?:bottleneck|issue|error|errors|delays|incidents|defects|inconsistent|duplicate|outages?)\b/i.test(
            line,
          ) && 'problem',
        ].filter(Boolean);
        const relevant = !!anchor || matches > 0 || title || roleEvidence;
        const detail = /\b(?:using|with|through|by \w+ing|across|for the)\b/i.test(text);
        const proof = topics.includes('validation') || topics.includes('reliability');
        const signal =
          (track === 'expert' || track === 'technical') && proof
            ? 5
            : track === 'graduate' && !project
              ? 6
              : track === 'transition' && relevant
                ? 4
                : 0;
        const outcome = !constrained && result.test(text) && /\d/.test(text);
        const management = input.stage === 'lead' && leader.test(text);
        const rank =
          (constrained ? -30 : 0) +
          signal +
          (roleEvidence && !constrained ? 94 : 0) +
          Number(detail) * 2 +
          (anchor ? { required: 65, responsibility: 31, preferred: 2 }[anchor.priority] : 0) +
          Math.min(matches, 3) * 6 +
          Number(title) * 3 +
          Number(outcome) * 5 +
          Number(management) * 7 +
          Number(/\d/.test(text)) * 2;
        return {
          ref: id + ':' + i,
          rank,
          project,
          proofTypes: constrained ? ['qualified'] : proofTypes,
          source: line,
          text,
          constrained,
          outcome,
          management,
          roleEvidence: roleEvidence && !constrained,
          matched: relevant,
          emphasis: constrained
            ? 'respect attribution'
            : outcome
              ? 'measured result'
              : management
                ? 'personal decision'
                : proof
                  ? 'verification'
                  : detail
                    ? 'method and deliverable'
                    : project
                      ? 'project output'
                      : 'specific contribution',
        };
      });
      // Sentences like "This reduced..." depend on the preceding line.
      if (!lines.some((l) => /^(?:this|that|it|these|which|as a result|then|afterward|they|its)\b/i.test(l)))
        ranked.sort((a, b) => b.rank - a.rank);
      return { id, ranked };
    });
  const pool = groups
    .flatMap((g) => g.ranked)
    .filter(
      (r) =>
        !r.constrained &&
        r.text.length <= 3000 &&
        !/^(?:this|that|it|these|as a result|the team|they)\b/i.test(r.text),
    );
  const score = (r: (typeof pool)[number]) =>
    r.rank +
    Number(r.project && input.stage === 'student') * 30 +
    Number(r.project && input.stage === 'transition' && r.matched) * 12;
  pool.sort((a, b) => score(b) - score(a));
  const profile: { text: string; refs: string[] }[] = [];
  const primary = pool.find((r) => activity(r.text) && (!r.outcome || r.management));
  const win = pool.find(
    (r) =>
      r !== primary &&
      r.outcome &&
      /^(?:Reduced|Cut|Increased|Improved|Shortened|Saved|Lowered|Raised|Grew) /.test(r.text),
  );
  if (primary && !input.omitSummary && /^[A-Z]/.test(primary.text)) {
    const phrase = activity(primary.text);
    const other = pool.find(
      (r) =>
        r !== primary &&
        r !== win &&
        !r.outcome &&
        r.ref.split(':')[0] === primary.ref.split(':')[0] &&
        activity(r.text) &&
        activity(r.text).split(' ')[0] !== phrase.split(' ')[0] &&
        activity(r.text).length + phrase.length < 133,
    );
    const intro = primary.project
      ? 'Project experience '
      : input.stage === 'transition'
        ? 'Prior experience '
        : 'Experience ';
    profile.push({
      text: intro + phrase + (other ? ' and ' + activity(other.text) : '') + '.',
      refs: other ? [primary.ref, other.ref] : [primary.ref],
    });
    if (win && win.project === primary.project && win.ref.split(':')[0] === primary.ref.split(':')[0]) {
      // Keep the result in the opening and its detailed method in the experience section.
      const shorter = win.text.match(
        /^((?:Reduced|Cut|Increased|Shortened|Lowered|Raised) [^.;]+? from \d[^.;]*? to \d[\d,.]*\s*(?:%|ms|hours?|minutes?|weeks?|days?|seconds?)?) by [a-z]+ing [^.;]+\.$/i,
      );
      if (shorter && !/\d/.test(win.text.slice(shorter[1].length)))
        profile.push({ text: shorter[1] + '.', refs: [win.ref] });
    }
    if (input.stage === 'transition') {
      const bridge = pool.find((r) => r.project !== primary.project && activity(r.text));
      if (bridge)
        profile.push({
          text: (bridge.project ? 'Project experience ' : 'Prior experience ') + activity(bridge.text) + '.',
          refs: [bridge.ref],
        });
    }
  }
  const lead = pool.slice(0, 5);
  // Distill concrete work into distinct, cited capabilities. Do not stitch
  // together roles, or derive a skill from a desired job or skill list.
  const abilities = new Map<string, { name: string; ref: string }>();
  for (const row of pool) {
    for (const name of strengths([row.text]).keys()) {
      if (!abilities.has(name)) abilities.set(name, { name, ref: row.ref });
    }
  }
  const strengthsBySource = [...abilities.values()].slice(0, 6);
  const first = strengthsBySource[0];
  if (!input.omitSummary && first && /^[A-Za-z]/.test(pool[0]?.text || '')) {
    const related = strengthsBySource.find(
      (s) => s.name !== first.name && s.ref !== first.ref && s.ref.split(':')[0] === first.ref.split(':')[0],
    );
    if (related) {
      const prefix = first.ref.startsWith('project')
        ? 'Project experience in '
        : track === 'transition'
          ? 'Prior experience in '
          : 'Experience in ';
      profile.push({ text: prefix + first.name + ' and ' + related.name + '.', refs: [first.ref, related.ref] });
    }
  }
  // Each outcome must stand on its own, be in the same role, and
  // retain its metric, direction and qualifiers. Do not imply causality.
  if (first && !input.omitSummary && !first.ref.startsWith('project')) {
    const wins = pool
      .filter((r) => r.outcome && r.ref.split(':')[0] === first.ref.split(':')[0])
      .flatMap((r) =>
        r.source
          .split(/(?<=[.!?])\s+/)
          .filter(
            (s) =>
              /^(?:Reduced|Cut|Improved|Increased|Saved|Shortened|Lowered|Raised|Grew)\b/.test(s) &&
              /\d/.test(s) &&
              s.length <= 130 &&
              !/\b(?:it|this|these|they|that|their|we|our|team)\b/i.test(s),
          )
          .map((text) => ({ text, ref: r.ref })),
      );
    const win = wins[0];
    const next = win && wins.find((w) => w.ref !== win.ref && w.text !== win.text);
    if (win && !profile.some((p) => p.text === win.text)) profile.push({ text: win.text, refs: [win.ref] });
    if (win && next && win.text.length + next.text.length < 174) {
      const text = win.text.replace(/\.$/, '') + ' and ' + next.text[0].toLowerCase() + next.text.slice(1);
      profile.push({ text, refs: [win.ref, next.ref] });
    }
    // Preserve a concise existing introduction when it carries the candidate's own title.
    const previous = input.blocks.find((b) => b.id === 'summary')?.lines[0]?.split(/(?<=[.!?])\s+/)[0];
    if (
      previous &&
      previous.length < 164 &&
      /\b(?:experience in|specializing in|focused on)\b/i.test(previous) &&
      !limited.test(previous) &&
      !/\d/.test(previous)
    )
      profile.unshift({ text: previous, refs: ['summary:0'] });
  }
  return {
    groups,
    track,
    instruction: writingNotes[track],
    strengthsBySource,
    profile,
    focusRefs: lead.map((r) => r.ref),
    themes: [...strengths(lead.map((r) => r.text)).keys()].slice(0, 3),
  };
}
