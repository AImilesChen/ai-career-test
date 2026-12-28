import type { Draft } from './builder-model';
import { writingBlocks } from './builder-generation';
import { topicsFor } from './builder-evidence';

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#%]+/gu, ' ')
    .trim();
const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.replace(/^\s*[•*-]\s+/, '').trim())
    .filter(Boolean);
const skills = (s: string) =>
  s
    .split('\n')
    .flatMap((line) => line.replace(/^[^:]{1,40}:\s+/, '').split(/[,;|•]/))
    .map((s) => s.trim())
    .filter(Boolean);

// Quote the displayed draft, not the response or an inferred hiring outcome.
// Moving a sentence to another position does not make it a new achievement.
export function revisionHighlight(before: Draft, current: Draft) {
  const work = (d: Draft) => d.jobs.flatMap((j) => lines(j.lines));
  const old = new Set([...work(before), ...lines(before.projects), ...lines(before.summary)].map(normalize));
  const focus = topicsFor(current.role);
  const sections = [
    { label: 'Work experience', entries: work(current) },
    {
      label: 'Projects',
      entries: writingBlocks(current)
        .blocks.filter((b) => b.id.startsWith('project'))
        .flatMap((b) => b.lines),
    },
  ];
  const candidates = sections.flatMap(({ label, entries }) =>
    entries
      .filter((text) => text.length >= 12 && text.length <= 255 && !old.has(normalize(text)))
      .map((text) => ({
        label,
        text,
        weight:
          Number(topicsFor(text).some((t) => focus.includes(t))) * 8 +
          Number(label === 'Projects' && current.emphasis === 'projects') * 4 +
          Number(/\d/.test(text)) * 2 +
          Number(
            /\d/.test(text) &&
              /\b(improved|cut|increased|reduced|saved|grew|raised|lowered|shortened|boosted)\b/i.test(text),
          ) *
            3 +
          Number(text.length > 52),
      })),
  );
  const lead = candidates.sort((a, b) => b.weight - a.weight)[0];
  const summary = lines(current.summary).find((s) => !old.has(normalize(s)) && s.length <= 300);
  const known = new Set(skills(before.skills).map(normalize));
  const added = skills(current.skills).filter((s) => s.length < 45 && !known.has(normalize(s)));
  return {
    example: lead || (summary ? { label: 'Summary', text: summary } : undefined),
    added: [...new Set(added)].slice(0, 3),
  };
}

// Preserve the original string, punctuation and line breaks in the comparison.
export function newPhrases(before: string, after: string) {
  const seen = new Set(normalize(before).split(' '));
  const parts: { value: string; newWord: boolean }[] = [];
  for (const value of after.match(/[\p{L}\p{N}+#%]+|[^\p{L}\p{N}+#%]+/gu) || []) {
    const word = normalize(value);
    const newWord =
      !!word &&
      !seen.has(word) &&
      (word.length > 3 || /\d|[^\x00-\x7f]|[+#]/.test(word) || /^[A-Z]{2,}$/.test(value));
    const last = parts.at(-1);
    if (last && last.newWord === newWord) last.value += value;
    else parts.push({ value, newWord });
  }
  return parts;
}
