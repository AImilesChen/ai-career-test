import type { Draft } from './builder-model';
import type { Generated } from './builder-studio';
import type { Block } from './builder-generation';

// Tie each follow-up to the exact line that prompted it. Ambiguous matches
// and outdated answers have no effect on a later draft.
export function answerRefs(blocks: Block[], answers: Generated['answers'] = []) {
  return answers.flatMap(({ area, parts }) => {
    const matches: string[][] = [];
    for (const { id, lines } of blocks) {
      if (area === 'projects' ? !id.startsWith('project') : area !== id) continue;
      lines.forEach((_, i) => {
        if (parts.every((p, j) => p.trim() === lines[i + j]))
          matches.push(parts.map((_, j) => id + ':' + (i + j)));
      });
    }
    return matches.length === 1 ? matches : [];
  });
}

// Use the original facts only while the corresponding free suggestion is still
// intact. Never bring back deleted lines, cross employers or resurrect old answers.
export function originalMaterial(
  current: Draft,
  report: Generated,
  decisions: Record<string, string>,
  detached: boolean,
): Draft {
  const { d: free, material } = report;
  if (!material || detached) return current;
  function untouched(id: string, value: string, generated: string) {
    return value === generated && decisions[id] !== 'Original' && decisions[id] !== 'Edited';
  }
  const jobs = current.jobs.map((job, i) => {
    const prior = free.jobs[i],
      raw = material.jobs[i];
    if (
      !prior ||
      !raw ||
      prior.dates !== job.dates ||
      prior.title !== job.title ||
      prior.company !== job.company ||
      !untouched('job' + i, job.lines, prior.lines)
    )
      return job;
    return { ...job, lines: raw.lines };
  });
  return {
    ...current,
    jobs,
    summary: untouched('summary', current.summary, free.summary) ? material.summary : current.summary,
    projects: untouched('projects', current.projects, free.projects) ? material.projects : current.projects,
    skills: untouched('skills', current.skills, free.skills) ? material.skills : current.skills,
  };
}
