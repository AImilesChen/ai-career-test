import { analyzePosting, demonstratedAction, topicsFor } from './builder-evidence';
import { labels, sectionOrder, type Draft } from './builder-model';
import { writingBlocks } from './builder-generation';
import { projectBlocks } from './builder-path';

// The user can supply one missing detail, or generate straight away. Inspect
// individual contributions, including short ones inside otherwise rich roles.
const stockTask = /\b(inventory|stock|shipments?|warehous\w*|skus?|cycle counts?)\b/i;
export function relatedAnswers(d: Draft, groups: string[][]) {
  const { blocks } = writingBlocks(d);
  const lines = new Map(blocks.flatMap(b => b.lines.map((text, i) => [b.id + ':' + i, text] as const)));
  return groups.map(([first, ...others]) => {
    if (!stockTask.test(lines.get(first) || '')) return [first, ...others];
    return [first, ...others.filter(ref => /\b(inventory|stock|shipments?|warehous\w*|skus?|counts?|discrepanc\w*|quantities|shortages?|physical|reconcil\w*)\b/i.test(lines.get(ref) || ''))];
  }).filter(group => group.length > 1);
}
export function detailPrompt(d: Draft, posting = '', followUps: string[][] = [], selectedRef?: string) {
  followUps = relatedAnswers(d, followUps);
  const { blocks, projects } = writingBlocks(d);
  const needs = analyzePosting(posting).needs;
  const target = topicsFor(d.role);
  const candidate = blocks
    .filter((b) => b.id !== 'summary')
    .flatMap((b) =>
      b.lines.map((line, i) => {
        const topics = topicsFor(line);
        const ref = b.id + ':' + i;
        const programming = /\b(?:bugs?|defects?|debug\w*)\b/i.test(line);
        const quote = /\b(?:quotes?|quotations?)\b/i.test(line);
        const specific =
          programming && /\b(?:software|developer|programmer|frontend|backend|devops)\b/i.test(d.role);
        const relevant = specific || topics.some((t) => target.includes(t));
        const jobMatch = topics.some((t) => needs.has(t));
        const answered = followUps.some(
          (group) =>
            group.slice(1).includes(ref) ||
            (group[0] === ref &&
              group.slice(1).some((key) => {
                const detail = b.lines[Number(key.split(':')[1])];
                if (!detail) return false;
                // An answer about an unrelated task should not hide a missing technical example.
                if (quote)
                  return /\b(quot\w*|pric\w*|discounts?|estimates?|terms|proposals?|customer requirements)\b/i.test(
                    detail,
                  );
                const related = topicsFor(detail);
                return (
                  !programming ||
                  related.some((t) => t === 'engineering' || t === 'validation' || t === 'reliability') ||
                  !related.some(
                    (t) => t === 'reporting' || t === 'marketing' || t === 'acquisition' || t === 'finance',
                  )
                );
              })),
        );
        if (selectedRef ? ref !== selectedRef : (
          answered ||
          !demonstratedAction(line) ||
          line.length > 125 ||
          /\d+\s*(?:%|\+|x\b)|\b(?:increased|decreased|saved|cut|reduced|improved|grew|resulting in|so that)\b/i.test(
            line,
          ) ||
          (line.length > 63 && /\b(?:using|through|with|for|by|across)\b/i.test(line))
        )) return;
        if (!selectedRef && b.lines.length > 1 && !relevant && !jobMatch && line.length > 54) return;
        return {
          ref,
          line,
          id: b.id,
          programming,
          quote,
          score:
            Number(quote && /\b(?:marketing|sales|commercial|business development)\b/i.test(d.role)) * 6 +
            Number(relevant) * 8 +
            Number(jobMatch) * 4 +
            Number(line.length < 42) * 2 +
            Number(b.id.startsWith('project') && !d.jobs.some((j) => j.lines.trim())),
        };
      }),
    )
    .filter((c) => !!c)
    .sort((a, b) => b.score - a.score)[0];
  if (!candidate) return;
  const { id, line, programming, ref } = candidate;
  const project = id.startsWith('project');
  const index = Number(id.replace(/^\D+/, ''));
  const context = project
    ? projects[index].header[0]
    : [d.jobs[index].title, d.jobs[index].company].filter(Boolean).join(' · ');
  const [question, hint] = stockTask.test(line)
    ? ['How did you check inventory and handle discrepancies?', 'What did you compare the records with? What did you do if the counts differed?']
    : candidate.quote
    ? ['What went into your sales quotes?', 'For example, which customer needs or price terms did you check?']
    : programming
      ? [
          'What did you fix, and how did you check it?',
          'Name the feature, the problem and how you tested the fix.',
        ]
      : /\b(?:cleaned|validated|standardized|deduplicated|datasets?)\b/i.test(line)
        ? [
            'What data did you work on, and what improved?',
            'Mention a tool, an error you fixed or who used the data.',
          ]
        : /\b(?:reports?|dashboards?|forecast\w*)\b/i.test(line)
          ? [
              'Who used your work, and what decision did it help them make?',
              'Describe one report and how someone used it.',
            ]
          : /\b(?:clients?|customers?|tickets?|sales)\b/i.test(line)
            ? ['What did you help a customer do?', 'Describe one need, your action and the outcome.']
            : project
              ? ['What did you build or test yourself?', 'Describe your part and what you learned from testing.']
              : ['How did you do this work, and what changed?', 'One example is enough. Numbers are optional.'];
  return {
    project,
    index,
    id,
    ref,
    line,
    question,
    hint,
    choices: candidate.quote
      ? ['Checked customer requirements', 'Verified prices', 'Compared discount options', 'Reviewed payment terms']
      : [],
    context: context || (project ? 'Project ' : 'Role ') + (index + 1),
  };
}

// withDetails appends only new lines. Link those lines to the selected action,
// including when an earlier answer already belongs to a different bullet.
export function linkDetail(
  groups: string[][],
  prompt: ReturnType<typeof detailPrompt>,
  before: Draft,
  after: Draft,
) {
  if (!prompt || before === after) return groups;
  const size = (d: Draft) => writingBlocks(d).blocks.find((b) => b.id === prompt.id)?.lines.length || 0;
  const start = size(before),
    end = size(after);
  if (end <= start) return groups;
  const refs = Array.from({ length: end - start }, (_, i) => prompt.id + ':' + (start + i));
  return [...groups, [prompt.ref, ...refs]];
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
