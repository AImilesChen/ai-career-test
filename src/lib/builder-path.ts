import { plain, readDraft, position, type Draft } from './builder-model';
import {
  applyEdits,
  fromProfile,
  prompts,
  propose,
  supplement,
  type Edit,
  type Profile,
  type Signals,
} from './builder-guide';

// The original stays immutable. Choices refer to source indices, never to ranked text.
export function assemble(profiles: Profile[], theme: Draft['theme'], layout: Draft['layout']): Draft {
  const [person, ...rest] = profiles;
  const parts = [
    fromProfile(person, theme),
    ...rest.map((item) => fromProfile({ ...item, name: person.name, role: person.role }, theme)),
  ];
  const jobs = parts.flatMap((p) => p.jobs).filter((j) => j.lines);
  const skills = new Map<string, string>();
  for (const d of parts)
    for (const word of d.skills
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean))
      if (!skills.has(word.toLowerCase())) skills.set(word.toLowerCase(), word);
  return readDraft({
    ...parts[0],
    layout,
    jobs: jobs.length ? jobs : [position()],
    projects: parts
      .map((p) => p.projects)
      .filter(Boolean)
      .join('\n\n'),
    skills: [...skills.values()].join(', '),
  });
}
export function projectBlocks(value: string) {
  if (value.includes('\n\n')) return value.split('\n\n');
  const chunks = value.trim().split(/\n(?=[^•* \n-][^\n]{0,120}\n(?:[^\n]{0,80}\n)?[•*-] )/);
  return chunks.length > 1 && chunks.every((c) => /\n[•*-] /.test(c)) ? chunks : [value];
}
export type Level = 'Conservative' | 'Balanced' | 'Advanced';
export type Selection = { omit: string[]; order: Record<number, number[]> };
export const initialSelection = (): Selection => ({ omit: [], order: {} });
export const bullets = (text: string) => {
  const lines = text.split('\n');
  return lines.every((l) => /^\s*[•*-]\s+\S/.test(l)) ? lines : [];
};
export function choose(base: Draft, choice: Selection): Draft {
  const jobs = base.jobs.flatMap((j, i) => {
    if (choice.omit.includes('role-' + i)) return [];
    const rows = bullets(j.lines);
    if (!rows.length) return [j];
    const order = choice.order[i] || rows.map((_, k) => k);
    return [
      {
        ...j,
        lines: order
          .filter((k) => !choice.omit.includes(i + '-' + k))
          .map((k) => rows[k])
          .join('\n'),
      },
    ];
  });
  return {
    ...base,
    jobs: jobs.length ? jobs : [position()],
    projects: projectBlocks(base.projects)
      .filter((_, i) => !choice.omit.includes('project-' + i))
      .join(base.projects.includes('\n\n') ? '\n\n' : '\n'),
  };
}
export function questions(d: Draft, s: Signals) {
  const list = prompts(d, s);
  if (!s.criteria?.some((c) => c.kind === 'skill' && !c.supported)) return list;
  return list.filter((q) => q.key !== 'project');
}
export type Proof = { destination: string; text: string; projectName?: string };
export function evidenceDraft(
  d: Draft,
  answers: Record<string, string>,
  proofs: Record<string, Proof>,
  signals: Signals,
) {
  const out = supplement(d, questions(d, signals), answers);
  for (const { text, destination, projectName } of Object.values(proofs)) {
    const line = text.trim().replace(/^[•*-]\s+/, '');
    if (!line || /^(?:n\/a|none|no|skip|unknown|not applicable)\.?$/i.test(line)) continue;
    const value = '• ' + line.replace(/([^.!?。！？])$/u, '$1.');
    if (destination === 'project') {
      const name = projectName?.trim();
      if (out.projects.trim() && !name) throw Error('Name the project in your job requirements so it stays separate.');
      out.projects = [out.projects, [name, value].filter(Boolean).join('\n')].filter(Boolean).join('\n\n');
    } else {
      const j = out.jobs[Number(destination)];
      if (!j || !destination) throw Error('Choose where your example belongs.');
      j.lines = [j.lines, value].filter(Boolean).join('\n');
    }
  }
  return readDraft(out);
}
export function versionEdits(
  original: Draft,
  selected: Draft,
  filled: Draft,
  signals: Signals,
  created: boolean,
  manualOrder: boolean,
  level: Level = 'Balanced',
) {
  const edits = propose(selected, filled, signals, created, manualOrder || level === 'Conservative');
  if (created && !selected.jobs.some((j) => j.lines) && !selected.projects) {
    const i = edits.findIndex((e) => e.key === 'summary');
    if (i >= 0) edits.splice(i, 1);
  }
  if (level === 'Conservative') {
    for (let i = edits.length - 1; i >= 0; i--) {
      const e = edits[i];
      if (
        (e.key === 'summary' && !created && filled.summary === selected.summary) ||
        (e.key === 'skills' && filled.skills === selected.skills)
      )
        edits.splice(i, 1);
    }
  }
  if (level === 'Advanced' && !manualOrder) {
    // Preserve dates and employers. Collapse identical evidence within a single role only.
    filled.jobs.forEach((j, i) => {
      if (!bullets(j.lines).length) return;
      const text = applyEdits(selected, edits).jobs[i].lines;
      const after = [...new Set(text.split('\n'))].join('\n');
      if (after === text) return;
      const key = 'job' + i;
      const old = edits.findIndex((x) => x.key === key);
      if (old >= 0) edits.splice(old, 1);
      edits.push({
        key,
        title: 'Experience · ' + j.title,
        before: selected.jobs[i].lines,
        after,
        reason: 'Combines duplicate lines from this role.',
        apply: (d) => ({ ...d, jobs: d.jobs.map((row, k) => (k === i ? { ...row, lines: after } : row)) }),
      });
    });
  }
  const next = applyEdits(selected, edits);
  const changes: Edit[] = [];
  const changedRoles = JSON.stringify(original.jobs) !== JSON.stringify(selected.jobs);
  if (changedRoles) {
    const describe = (d: Draft) =>
      d.jobs.map((j) => [j.title, j.company, j.dates, j.lines].filter(Boolean).join('\n')).join('\n\n');
    changes.push({
      key: 'jobs',
      title: 'Selected experience',
      before: describe(original),
      after: describe(next),
      reason: 'Uses your selection for this copy. The original keeps all roles.',
      apply: (d) => ({ ...d, jobs: next.jobs }),
    });
  }
  if (selected.projects !== original.projects) {
    changes.push({
      key: 'projects',
      title: 'Selected projects',
      before: original.projects,
      after: next.projects,
      reason: 'Only this copy changes.',
      apply: (d) => ({ ...d, projects: next.projects }),
    });
  }
  return [
    ...changes,
    ...edits.filter(
      (e) =>
        !(changedRoles && /^job\d+$/.test(e.key)) && !(e.key === 'projects' && selected.projects !== original.projects),
    ),
  ];
}
export function chosenVersion(base: Draft, edits: Edit[], ignored: string[], name: string) {
  const result = applyEdits(base, edits, ignored);
  if (!plain(result).trim()) throw Error('Keep at least one section.');
  return { ...result, title: name.trim() || result.title };
}
