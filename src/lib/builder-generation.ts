import { declaredSkills } from './builder-content';
import { readAnchors, type Anchor } from './builder-evidence';
import { stages, type Stage } from './builder-strategy';
import type { Draft } from './builder-model';
import { projectBlocks, type Level } from './builder-path';
import type { Signals } from './builder-guide';
export type Block = { id: string; lines: string[] };
export type GenerationInput = {
  whole?: true;
  listedSkills?: string[];
  targetRoles?: string[];
  followUps?: string[][];
  anchors?: Anchor[];
  omitSummary?: true;
  stage?: Stage;
  mode: Level;
  target: string;
  focus: string[];
  blocks: Block[];
};
export type Revision = { refs?: string[]; id: string; lines: string[]; reason: string };
export class WritingFeedback extends Error {
  constructor(message: string, readonly code: string, readonly preview: Revision[] = []) {
    super(message);
  }
}
export type Writer = {
  remaining: number;
  generate: (input: GenerationInput, baseline?: import('./builder-improvement').Comparison) => Promise<Revision[]>;
};
const contact =
  /(?:@|https?:|www\.|linkedin\.|github\.|(?:\d[\s()+.-]*){7}|[\p{L}\d.-]+\.(?:com|org|net|io|edu)\b)/iu;
export function cleanInput(raw: unknown): GenerationInput {
  const v = raw as GenerationInput;
  if (
    !v ||
    !['Balanced', 'Conservative', 'Advanced'].includes(v.mode) ||
    (v.stage !== undefined && (typeof v.stage !== 'string' || !Object.hasOwn(stages, v.stage))) ||
    typeof v.target !== 'string' ||
    v.target.length > 100 ||
    !Array.isArray(v.focus) ||
    v.focus.length > 32 ||
    v.focus.some((k) => typeof k !== 'string' || k.length > 90) ||
    !Array.isArray(v.blocks) ||
    !v.blocks.length ||
    v.blocks.length > 70
  )
    throw Error('Invalid generation request.');
  const ids = new Set<string>();
  const blocks = v.blocks.map((b) => {
    if (
      !b ||
      typeof b.id !== 'string' ||
      !/^(summary|job\d{1,2}|project\d{1,2})$/.test(b.id) ||
      ids.has(b.id) ||
      !Array.isArray(b.lines) ||
      !b.lines.length ||
      b.lines.some((l) => typeof l !== 'string' || !l.trim() || l.length > 3000 || /[\r\n]/.test(l))
    )
      throw Error('Check your sections before generating.');
    ids.add(b.id);
    return { id: b.id, lines: b.lines };
  });
  const followUps = v.whole === true ? v.followUps : undefined;
  if (followUps !== undefined) {
    const refs = new Map<string, string>(
      blocks.flatMap((b) => b.lines.map((_, i) => [b.id + ':' + i, b.id] as const)),
    );
    if (
      !Array.isArray(followUps) ||
      followUps.length > refs.size ||
      followUps.some(
        (group) =>
          !Array.isArray(group) ||
          group.length < 2 ||
          group.length > refs.size ||
          new Set(group).size !== group.length ||
          group.some(
            (ref) =>
              typeof ref !== 'string' ||
              !refs.has(ref) ||
              refs.get(ref) === 'summary' ||
              refs.get(ref) !== refs.get(group[0]),
          ),
      )
    )
      throw Error('Check your follow-up references.');
  }
  const targetRoles = v.whole === true ? v.targetRoles : undefined;
  if (
    targetRoles !== undefined &&
    (!Array.isArray(targetRoles) ||
      targetRoles.length > blocks.length ||
      targetRoles.some((id) => typeof id !== 'string' || !id.startsWith('job') || !ids.has(id)))
  )
    throw Error('Check the role references.');
  const listedSkills = v.whole === true ? v.listedSkills : undefined;
  if (
    listedSkills !== undefined &&
    (!Array.isArray(listedSkills) ||
      listedSkills.length > 32 ||
      listedSkills.some((t) => typeof t !== 'string' || t.length > 60 || declaredSkills(t)[0] !== t))
  )
    throw Error('Check your skills list.');
  const input = {
    ...(followUps?.length ? { followUps } : {}),
    ...(targetRoles?.length ? { targetRoles: [...new Set(targetRoles)] } : {}),
    ...(listedSkills?.length ? { listedSkills } : {}),
    ...(v.whole && v.anchors !== undefined ? { anchors: readAnchors(v.anchors, blocks) } : {}),
    ...(v.whole === true ? { whole: true as const } : {}),
    ...(v.omitSummary === true ? { omitSummary: true as const } : {}),
    ...(v.stage ? { stage: v.stage } : {}),
    target: v.target,
    focus: v.focus,
    mode: v.mode,
    blocks,
  };
  if (JSON.stringify(input).length > 20000) throw Error('Select fewer entries for a single AI draft.');
  if (
    contact.test(
      [input.target, ...input.focus, ...(input.listedSkills || []), ...blocks.flatMap((b) => b.lines)].join('\n'),
    )
  )
    throw Error('Remove contact details, links or long number strings from the selected text first.');
  return input;
}
// Keep headers, names, employers, dates, education and contact fields out of the provider payload.
export function writingBlocks(d: Draft) {
  const blocks: Block[] = [];
  const add = (id: string, value: string) => {
    const lines = value
      .split('\n')
      .map((x) => x.trim().replace(/^[•*-]\s+/, ''))
      .filter(Boolean);
    if (lines.length) blocks.push({ id, lines });
  };
  add('summary', d.summary);
  d.jobs.forEach((j, i) => add('job' + i, j.lines));
  const projects = projectBlocks(d.projects).map((chunk, i) => {
    const lines = chunk.split('\n');
    const first = lines.findIndex((x) => /^\s*[•*-]\s/.test(x));
    const header = first > 0 ? lines.splice(0, first) : [];
    add('project' + i, lines.join('\n'));
    return { chunk, header };
  });
  return { blocks, projects };
}
export function outline(
  d: Draft,
  mode: Level,
  target: string,
  signals: Signals,
  stage?: Stage,
  selected?: ReadonlySet<string>,
) {
  const { blocks, projects } = writingBlocks(d);
  const focus = [
    ...signals.priority,
    ...(signals.criteria || []).filter((c) => c.kind === 'skill' && c.supported).map((c) => c.term),
  ];
  const input = cleanInput({
    blocks: selected ? blocks.filter((b) => selected.has(b.id)) : blocks,
    omitSummary: selected && !selected.has('summary'),
    mode,
    stage,
    target,
    focus: [...new Set(focus)].slice(0, 32),
  });
  return {
    input,
    merge: (fallback: Draft, results: Revision[]) => {
      const updates = new Map(results.map((r) => [r.id, r]));
      const list = (x: Revision) => x.lines.map((t) => '• ' + t).join('\n');
      const reasons: Record<string, string> = {};
      const sources: Record<string, string[]> = {};
      for (const item of results) {
        const key = item.id.startsWith('project') ? 'projects' : item.id;
        const lines = (item.refs || [])
          .map((ref) => {
            const [id, index] = ref.split(':');
            return input.blocks.find((b) => b.id === id)?.lines[Number(index)];
          })
          .filter((x): x is string => !!x);
        sources[key] = [...new Set([...(sources[key] || []), ...lines])];
      }
      for (const r of results) reasons[r.id.startsWith('project') ? 'projects' : r.id] = r.reason;
      return {
        reasons,
        sources,
        version: {
          ...fallback,
          summary: updates.get('summary')?.lines.join(' ') || fallback.summary,
          jobs: fallback.jobs.map((j, i) => {
            const r = updates.get('job' + i);
            return r ? { ...j, lines: list(r) } : j;
          }),
          projects: !results.some((r) => r.id.startsWith('project'))
            ? fallback.projects
            : projects
                .map(({ chunk, header }, i) => {
                  const r = updates.get('project' + i);
                  return r ? [...header, list(r)].join('\n') : chunk;
                })
                .join(d.projects.includes('\n\n') ? '\n\n' : '\n'),
        },
      };
    },
  };
}
