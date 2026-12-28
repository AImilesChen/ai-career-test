import type { Block, GenerationInput, Revision } from './builder-generation';

// The current draft can be much more polished than the source sent to the writer.
// Send the site a compact comparison key per section, not another copy of the
// preview. These keys are for similarity only, never identity or authorization.
export type Comparison = { id: string; lines: number[][] }[];
const ignore = new Set(
  'a the an in on by as at for of to from with and or that who which through into my i me work experience using used it this have was were is are has had been also demonstrated skilled highly successful successfully effectively proactively proven strong excellent professional extensive proficient dedicated passionate dynamic results driven responsible duties included including'.split(
    ' ',
  ),
);
const synonyms = new Map<string, string>();
for (const row of [
  'built created developed produced made constructed',
  'reduced cut lowered decreased shortened',
  'improved enhanced increased raised boosted',
  'fixed resolved corrected repaired addressed',
  'bugs defects faults',
  'managed handled oversaw',
  'utilized leveraged applied',
  'clients customers',
  'helped assisted supported',
  'identified found detected',
  'collaborated partnered',
  'prepared drafted wrote',
]) {
  const group = row.split(' ');
  for (const term of group) synonyms.set(term, group[0]);
}
function code(word: string) {
  let value = 0;
  for (let j = 0; j < word.length; j++) value = (Math.imul(value, 31) + word.charCodeAt(j)) >>> 0;
  return value;
}
function terms(line: string) {
  const words =
    line
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[a-z]+|[\p{L}]+/gu) || [];
  return words
    .filter((t) => !ignore.has(t))
    .map((t) => code(synonyms.get(t) || t.replace(/([a-z]{4,})(?:ing|ed|es|s)$/, '$1')));
}
export function comparison(blocks: Block[]): Comparison {
  return blocks.map(({ id, lines }) => ({ id, lines: lines.map(terms) }));
}
export function readComparison(value: unknown, input: GenerationInput): Comparison {
  const fallback = comparison(input.blocks);
  if (value === undefined) return fallback;
  if (!Array.isArray(value) || value.length > 71) throw Error('Invalid draft comparison.');
  const seen = new Set<string>();
  for (const row of value) {
    if (
      !row ||
      typeof row.id !== 'string' ||
      !/^(summary|job\d{1,2}|project\d{1,2})$/.test(row.id) ||
      seen.has(row.id) ||
      !Array.isArray(row.lines) ||
      !row.lines.every(
        (l: unknown) => Array.isArray(l) && l.every((x) => Number.isInteger(x) && x >= 0 && x <= 0xffffffff),
      )
    )
      throw Error('Invalid draft comparison.');
    seen.add(row.id);
  }
  return value;
}
const pairs = (lines: number[][]) =>
  new Set(lines.flatMap((line) => line.slice(1).map((n, i) => line[i] + ':' + n)));
function changedSection(old: number[][], next: number[][], profile: boolean) {
  const existing = new Set(old.flat()),
    words = new Set(next.flat());
  const added = [...words].filter((w) => !existing.has(w)).length;
  const previous = pairs(old);
  const connections = [...pairs(next)].filter((p) => !previous.has(p)).length;
  // Movement, punctuation, splitting a sentence and swapping a verb are free.
  // A rewrite can also express the same facts with mostly existing vocabulary.
  if (!added || !connections) return false;
  if (profile) return words.size >= 5 && added >= 2 && connections >= 3;
  return (added >= 2 && connections >= 2) || (added >= 1 && connections >= 3);
}
export function meaningfulRewrite(input: GenerationInput, revisions: Revision[], current: Comparison) {
  if (!input.whole) return !!revisions.length;
  const original = comparison(input.blocks);
  const next = comparison(revisions);
  const prose = next.filter((r) => r.id !== 'summary');
  const changed = (r: Comparison[number], base: Comparison) =>
    changedSection(base.find((b) => b.id === r.id)?.lines || [], r.lines, r.id === 'summary');
  // Only count an improvement that survives comparison with BOTH the raw facts
  // (including the optional answer) and the draft the user can already download.
  if (prose.some((r) => changed(r, original) && changed(r, current))) return true;
  const intro = next.find((r) => r.id === 'summary');
  if (!intro || !changed(intro, current) || !changed(intro, original)) return false;
  // A summary that simply recycles another bullet or statistic is not a rewrite.
  const facts = original.filter((r) => r.id !== 'summary').flatMap((r) => r.lines);
  if (!facts.length) return true;
  if (!changedSection(facts, intro.lines, true)) return false;
  // With several achievements a summary alone cannot justify a whole-resume edit.
  return input.blocks.filter((b) => b.id !== 'summary').reduce((n, b) => n + b.lines.length, 0) <= 1;
}
