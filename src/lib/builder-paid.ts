import { topicsFor, demonstratedAction } from './builder-evidence';
import type { GenerationInput, Revision } from './builder-generation';
import { comparison, meaningfulRewrite, type Comparison } from './builder-improvement';

// Keep the full posting, employer names and the current draft out of the provider request.
const bridges: Record<string, string[]> = {
  marketing: ['acquisition', 'analysis', 'research', 'reporting', 'quality', 'automation', 'communication'],
  acquisition: ['marketing', 'service', 'analysis', 'communication', 'reporting'],
  engineering: ['validation', 'automation', 'reliability', 'quality'],
  analysis: ['reporting', 'quality', 'automation', 'research', 'finance'],
  operations: ['reporting', 'automation', 'leadership', 'communication', 'finance'],
  finance: ['quality', 'reporting', 'analysis', 'operations'],
  leadership: ['operations', 'communication', 'service'],
  service: ['communication', 'operations', 'quality'],
  research: ['analysis', 'validation', 'communication'],
};
export function applicationFocus(input: GenerationInput) {
  const role = input.target;
  const topics = new Set<string>(topicsFor(role));
  if (/\b(?:analyst|analytics)\b/i.test(role)) topics.add('analysis');
  if (/\b(?:accountant|auditor|financial)\b/i.test(role)) topics.add('finance');
  if (/\b(?:project|program|operations|logistics)\b/i.test(role)) topics.add('operations');
  if (/\b(?:design|research|ux)\w*\b/i.test(role)) topics.add('research');
  const adjacent = new Set([...topics].flatMap((t) => bridges[t] || []));
  const work = input.blocks
    .filter((b) => b.id !== 'summary')
    .flatMap((b) => b.lines.map((line, i) => ({ ref: b.id + ':' + i, line })));
  const direct: string[] = [],
    transferable: string[] = [];
  for (const { line, ref } of work) {
    if (!demonstratedAction(line)) continue;
    const areas = topicsFor(line);
    if (areas.some((t) => topics.has(t))) direct.push(ref);
    else if (areas.some((t) => adjacent.has(t))) transferable.push(ref);
  }
  return {
    direct: direct.slice(0, 10),
    transferable: transferable.slice(0, 10),
    // A target title is a goal. Its absence from verified job titles is not proof of a career change.
    capabilityLed: !!role && !input.targetRoles?.length,
    profileExpected: !input.omitSummary && (work.length >= 2 || work.some((r) => r.line.length >= 110)),
  };
}
export type RetryReason = 'facts' | 'profile' | 'relevance' | 'rewrite';
export function reviewPaidDraft(
  input: GenerationInput,
  revisions: Revision[],
  baseline: Comparison,
): RetryReason | undefined {
  if (!input.whole) return;
  if (!revisions.length) return 'facts';
  if (!meaningfulRewrite(input, revisions, baseline)) return 'rewrite';
  const focus = applicationFocus(input);
  const profile = revisions.find((r) => r.id === 'summary');
  const work = revisions.filter((r) => r.id !== 'summary');
  const knownSummary = baseline.find((r) => r.id === 'summary');
  if (
    focus.profileExpected &&
    (knownSummary?.lines.length ||
      input.blocks.some((b) => b.id === 'summary') ||
      input.blocks.some((b) => b.lines.join(' ').length >= 110))
  ) {
    if (!profile || !work.length) return 'profile';
    if (!meaningfulRewrite(input, work, baseline)) return 'rewrite';
    const intro = comparison([profile])[0].lines;
    const content = intro.flat();
    const achievements = [...baseline, ...comparison([...work, ...input.blocks])]
      .filter((b) => b.id !== 'summary')
      .flatMap((b) => b.lines);
    if (
      intro.every((line) =>
        achievements.some(
          (l) => l.length >= 4 && new Set(l).size === new Set(line).size && line.every((t) => l.includes(t)),
        ),
      )
    )
      return 'profile';
    const previous = new Set(knownSummary?.lines.flat());
    if (new Set(content).size < 5 || new Set(content.filter((w) => !previous.has(w))).size < 2) return 'profile';
    const source = input.blocks.filter((b) => b.id !== 'summary').flatMap((b) => b.lines);
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
    const repeated = new Set(
      [...source, ...work.flatMap((b) => b.lines)].flatMap((l) => [l, ...l.split(/[.!?]\s+/)]).map(norm),
    );
    if (profile.lines.every((l) => repeated.has(norm(l)))) return 'profile';
    const refs = profile.refs || [];
    // Anchor the lead to actual evidence; no requirement to copy a job keyword.
    const relevant = focus.direct.length
      ? focus.direct
      : [...focus.transferable, ...(input.anchors || []).map((a) => a.ref)];
    if (relevant.length && !refs.some((ref) => relevant.includes(ref))) return 'relevance';
  }
}
