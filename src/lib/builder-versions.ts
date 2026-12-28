import { labels, sectionOrder, type Draft } from './builder-model';
import { writingBlocks } from './builder-generation';
import { projectBlocks } from './builder-path';

export function detailPrompt(d: Draft) {
  const { blocks, projects } = writingBlocks(d);
  const entry = blocks.find(
    (b) =>
      b.id !== 'summary' && b.lines.length <= 2 && b.lines.join(' ').length < 145 && !/\d/.test(b.lines.join(' ')),
  );
  if (!entry) return;
  const project = entry.id.startsWith('project');
  const index = Number(entry.id.replace(/^\D+/, ''));
  const context = project
    ? projects[index].header[0]
    : [d.jobs[index].title, d.jobs[index].company].filter(Boolean).join(' · ');
  return {
    project,
    index,
    context: context || (project ? 'Project ' : 'Role ') + (index + 1),
    line: entry.lines[0],
    prompts: [
      project ? 'What did you build or contribute?' : 'How did you do this work?',
      'Who used it or what changed?',
    ],
  };
}

export function withDetails(d: Draft, prompt: ReturnType<typeof detailPrompt>, answers: string[]) {
  if (!prompt) return d;
  const existing = prompt.project ? projectBlocks(d.projects)[prompt.index] : d.jobs[prompt.index].lines;
  const lines = existing.split('\n').map((s) => s.trim().replace(/^[•*-]\s+/, ''));
  const extra = [
    ...new Set(
      answers.map((s) =>
        s
          .trim()
          .replace(/\s+/g, ' ')
          .replace(/^[•*-]\s+/, ''),
      ),
    ),
  ]
    .filter((s) => s && !lines.includes(s))
    .map((s) => (prompt.project && !/^\s*[•*-]\s/m.test(existing) ? s : '• ' + s));
  if (!extra.length) return d;
  const next = [existing.trimEnd(), ...extra].join('\n');
  if (!prompt.project)
    return { ...d, jobs: d.jobs.map((j, i) => (i === prompt.index ? { ...j, lines: next } : j)) };
  const parts = projectBlocks(d.projects);
  parts[prompt.index] = next;
  return { ...d, projects: parts.join(d.projects.includes('\n\n') ? '\n\n' : '\n') };
}

export type VersionChange = { label: string; before: string; after: string };
export function versionChanges(previous: Draft, current: Draft): VersionChange[] {
  const changes: VersionChange[] = [];
  function pair(label: string, before: string, after: string) {
    if (before.trim() !== after.trim()) changes.push({ label, before, after });
  }
  const header = (d: Draft) => [d.name, d.role, d.contact].filter(Boolean).join('\n');
  pair('Contact and title', header(previous), header(current));
  const work = (d: Draft) =>
    d.jobs
      .map((j) => [[j.title, j.company, j.dates].filter(Boolean).join(' · '), j.lines].filter(Boolean).join('\n'))
      .filter(Boolean)
      .join('\n\n');
  for (const key of sectionOrder(current)) {
    if (key === 'experience') pair(labels[key], work(previous), work(current));
    else pair(labels[key], previous[key], current[key]);
  }
  return changes;
}
