import type { GenerationInput } from './builder-generation';
import { activity, impact, preservesFacts, professionalLine, strengths } from './builder-writing';

// Every candidate is anchored to the original input. No title, posting text or
// occupational description is ever used as a source of a claim.
const limited =
  /\b(?:we|our|they|not|never|no|only|without|estimated|up to|approximately|nearly|possible|potential|planned|proposed|aim(?:ed|ing)?|expected|projected|goal|hoping|aspiring|might|could|would|assisted|helped|supported|participated|contributed|collaborated|team effort|in progress|learning|intend|targeted|seeking)\b/i;
const result =
  /\b(?:increas(?:ed|ing)|reduc(?:ed|ing)|cut|raised|grew|lowered|saved|saving|shortened|improved|decreased)\b/i;
const leader = /^(?:Led|Managed|Supervised|Mentored|Coached|Trained|Onboarded|Directed)\b/i;
const words = (s: string) =>
  s
    .toLowerCase()
    .match(/[\p{L}\d+#]+/gu)
    ?.map((t) => (t.length > 4 ? t.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') : t)) || [];
function clean(s: string) {
  return ' ' + words(s).join(' ') + ' ';
}

// Tighten common tool-first and noun-heavy constructions with reversible
// transformations. Preserve technical names, units and the scope of the verb.
export function editorialLine(source: string) {
  if (limited.test(source) || source.length > 420) return source;
  const line = professionalLine(source, source).text;
  const action = line
    .replace(
      /^Used ([\w.+#/-]+(?: [\w.+#/-]+){0,2}) to (build|create|design|analyze|review|test|track|automate|manage|prepare|monitor|document|reconcile|forecast|validate) ([^.;!?]+)\.$/i,
      (all, tool, verb, object) => {
        if (/\b(and|or|by|using|with)\b/i.test(tool + ' ' + object) || !/[A-Z]/.test(tool)) return all;
        const past: Record<string, string> = {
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
        };
        return past[verb.toLowerCase()] + ' ' + object + ' using ' + tool + '.';
      },
    )
    .replace(
      /^Performed (?:a |an )?(review|analysis|audit|comparison|validation) of ([^.!?]+)\.$/i,
      (_, task, what) =>
        (
          ({
            review: 'Reviewed',
            analysis: 'Analyzed',
            audit: 'Audited',
            comparison: 'Compared',
            validation: 'Validated',
          }) as Record<string, string>
        )[task.toLowerCase()] +
        ' ' +
        what +
        '.',
    );
  const better = impact(action) || action;
  return preservesFacts(source, better) ? better : source;
}

export function editorialBrief(input: GenerationInput) {
  const focus = [...new Set(input.focus.map(clean).filter((t) => t.trim()))];
  const target = words(input.target).filter(
    (w) =>
      w.length > 3 &&
      !['senior', 'entry', 'junior', 'lead', 'manager', 'engineer', 'specialist', 'analyst', 'coordinator'].includes(w),
  );
  const groups = input.blocks
    .filter((b) => b.id !== 'summary')
    .map(({ id, lines }) => {
      const project = id.startsWith('project');
      const ranked = lines.map((line, i) => {
        const text = editorialLine(line),
          normalized = clean(line);
        const matches = focus.filter((t) => normalized.includes(t)).length;
        const title = target.some((t) => normalized.includes(' ' + t + ' '));
        const constrained = limited.test(line);
        const outcome = !constrained && result.test(text) && /\d/.test(text);
        const management = input.stage === 'lead' && leader.test(text);
        const rank =
          (constrained ? -30 : 0) +
          Math.min(matches, 3) * 6 +
          Number(title) * 3 +
          Number(outcome) * 5 +
          Number(management) * 7 +
          Number(/\d/.test(text)) * 2;
        return {
          ref: id + ':' + i,
          rank,
          project,
          text,
          constrained,
          outcome,
          management,
          matched: matches > 0 || title,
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
        !r.constrained && r.text.length <= 196 && !/^(?:this|that|it|these|as a result|the team|they)\b/i.test(r.text),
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
  return {
    groups,
    profile,
    focusRefs: lead.map((r) => r.ref),
    themes: [...strengths(lead.map((r) => r.text)).keys()].slice(0, 3),
  };
}
