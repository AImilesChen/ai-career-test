import { analyzeStructure } from './server/resume-quality';

// Use the same evidence and denominators as the ATS. No second score or upload.
export function builderCheck(text: string) {
  const { score, checks: breakdown, quality, issues } = analyzeStructure(text);
  const raw = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const suggestions: { text: string; tip: string }[] = [];
  const add = (tip: string, text = '') => {
    if (!suggestions.some((s) => s.tip === tip)) suggestions.push({ text, tip });
  };
  const missed = (key: string) => breakdown.some((c) => c.key === key && c.points < c.max);
  for (const item of issues) {
    if (
      ['contact_not_detected', 'missing_experience_heading', 'dates_unconfirmed', 'repeated_content'].includes(
        item.code,
      )
    )
      add(item.message);
  }
  const weak = quality.observations
    .filter((o) => ['action', 'goal', 'unclear'].includes(o.signal))
    .sort((a, b) => Number(a.signal === 'action') - Number(b.signal === 'action'));
  for (const { signal, span } of weak) {
    if (suggestions.length >= 3) break;
    const line = raw[span - 1]?.replace(/^(?:[-•*]|\d+[.)])\s+/, '') || '';
    if (signal === 'goal')
      add('Keep the goal separate. Describe the work you completed and any result you verified.', line);
    else if (signal === 'unclear')
      add('Start with a specific action. Say what you did and what you worked on.', line);
    else if (missed('context'))
      add(
        /\b(?:quotes?|quotations?)\b/i.test(line)
          ? 'Who needed the quote? Mention the requirements or pricing you checked and what the quote helped them decide.'
          : 'Who used your work, and what did it help them do? Include a result only if you can verify it.',
        line,
      );
  }
  if (!suggestions.length && (missed('actions') || missed('context')))
    add(
      quality.unique
        ? 'Clarify the action and who used the result in your work or project examples.'
        : 'Add a work or project example with an action and its purpose.',
    );
  return { score, breakdown, suggestions };
}
