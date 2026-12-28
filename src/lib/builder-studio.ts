import { plain, readDraft, type Draft } from './builder-model';
import { noSignals, type Signals } from './builder-guide';
import { findings, localReview, addNotes, joinedNote, type Notes } from './builder-coach';
import { versionEdits, chosenVersion, type Level } from './builder-path';
import { strategy, type Stage } from './builder-strategy';
import catalog from './occupation-index.json';
export type ChangeKey =
  | 'role'
  | 'summary'
  | 'projects'
  | 'education'
  | 'skills'
  | 'certifications'
  | 'other'
  | `job${number}`;
type Suggestion = { id: ChangeKey; label: string; before: string; after: string; why: string };
export const labels = {
  personal: 'Personal details',
  summary: 'Professional summary',
  jobs: 'Work experience',
  projects: 'Projects',
  skills: 'Skills',
  education: 'Education',
  certifications: 'Certifications',
  other: 'Additional information',
};
export type Generated = ReturnType<typeof generate>;
export function generate(
  base: Draft,
  role: string,
  jd: string,
  stage: Stage,
  notes: Notes = {},
  signals: Signals = noSignals,
  occupation?: string,
  level: Level = 'Balanced',
) {
  const plan = strategy(base, role, jd, signals, catalog, stage, occupation);
  const s = { ...signals, priority: plan.priorities },
    entries = findings(base, s, plan);
  const filled = addNotes(base, entries, notes, level);
  const initial = chosenVersion(base, versionEdits(base, base, filled, s, false, false, level), [], base.title);
  const review = localReview(
    base,
    filled,
    initial,
    s,
    entries,
    notes,
    level,
    false,
    role,
    strategy(filled, role, jd, s, catalog, stage, occupation),
  );
  // Do not rewrite contact information, including the user's separators.
  const d = { ...review.version, contact: base.contact };
  const changes: Suggestion[] = [];
  function add(id: ChangeKey, label: string, before: string, after: string, why: string) {
    if (before.trim() !== after.trim()) changes.push({ id, label, before, after, why });
  }
  add(
    'summary',
    'Professional summary',
    base.summary,
    d.summary,
    'Bring your most relevant work and its impact into the first few lines.',
  );
  add('role', 'Target headline', base.role, d.role, review.reasons.role);
  d.jobs.forEach((j, i) =>
    add(`job${i}`, j.title || 'Work experience', base.jobs[i].lines, j.lines, review.reasons['job' + i]),
  );
  for (const k of ['projects', 'skills', 'education', 'certifications', 'other'] as const)
    add(k, labels[k], base[k], d[k], review.reasons[k]);
  // Session-only. Never add raw answers to the saved draft or to an export.
  const material = addNotes(base, entries, notes, level, true);
  const answers = entries.flatMap((f) => {
    const reply = joinedNote(f, notes);
    if (!reply) return [];
    return [{ area: f.area === 'work' ? 'job' + f.index : 'projects', parts: [f.text, ...reply.split('\n')] }];
  });
  return { d, changes, review, base, stage, role, occupation, material, answers };
}
export function valueOf(d: Draft, key: ChangeKey): string {
  return key.startsWith('job')
    ? (d.jobs[Number(key.slice(3))]?.lines ?? '')
    : d[key as Exclude<ChangeKey, `job${number}`>];
}
export function revise(d: Draft, key: ChangeKey, text: string): Draft {
  return key.startsWith('job')
    ? { ...d, jobs: d.jobs.map((j, i) => (key === 'job' + i ? { ...j, lines: text } : j)) }
    : { ...d, [key]: text };
}
export type Copy = { id: string; draft: Draft; job: string };
export function localCopies(raw: string | null): Copy[] {
  if (!raw) return [];
  const items: Copy[] = JSON.parse(raw);
  if (!Array.isArray(items)) throw Error('storage');
  return items.map(({ id, draft, job }) => {
    if (typeof id !== 'string' || typeof job !== 'string' || job.length > 12000) throw Error('storage');
    return { id, draft: readDraft(draft), job };
  });
}
export function saveCopy(key: string, copy: Copy, remove = false) {
  const copies = localCopies(localStorage.getItem(key)).filter((x) => x.id !== copy.id);
  if (!remove) {
    if (!plain(copy.draft).trim()) throw Error('empty');
    copies.unshift({ ...copy, draft: readDraft(copy.draft) });
  }
  localStorage.setItem(key, JSON.stringify(copies));
  return copies;
}
