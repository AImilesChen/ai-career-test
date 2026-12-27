import { sectionName } from './resume-headings';

// Only offsets and rule identifiers go into the saved diagnostic. Source text
// remains behind the existing owner-checked, on-demand endpoint.
const rules = [
  'duty',
  'dense',
  'briefing',
  'dashboard',
  'forecast',
  'service',
  'build',
  'scope',
  'impact',
] as const;
export type WritingLine = {
  rule: (typeof rules)[number];
  section: 'experience' | 'projects';
  span: number;
  bullet: number;
};

export function readWriting(input: unknown, detailed = false): WritingLine[] | undefined {
  if (!Array.isArray(input) || input.length > (detailed ? 100 : 3)) return;
  const out: WritingLine[] = [];
  for (const row of input) {
    if (
      !row ||
      !rules.includes(row.rule) ||
      !['experience', 'projects'].includes(row.section) ||
      !Number.isSafeInteger(row.span) ||
      row.span < 1 ||
      !Number.isSafeInteger(row.bullet) ||
      row.bullet < 0
    )
      return;
    out.push({ rule: row.rule, section: row.section, span: row.span, bullet: row.bullet });
  }
  return out;
}

const marker = /^(?:[-•*]|\d+[.)])\s+/;
const exclude =
  /@|https?:|www\.|linkedin\.|github\.|\d[\d ().-]{7,}\d|\b(?:never|not|no|hope to|want to|plan to|would like to|learning|seeking|aspiring|planned to)\b/i;
const change =
  /\b(?:increased|decreased|reduced|cut|grew|saved|lowered|improved|raised|boosted|shortened|eliminated|accelerated|doubled|expanded|generated)\b/i;
const amount =
  /(?:\b\d+(?:\.\d+)?(?:%|x\b|\s+(?:hours?|days?|minutes?|weeks?|seconds?|users?|clients?|customers?|orders?|points?)\b)|[$€£]\s?\d)/i;
export function hasMeasuredOutcome(body: string) {
  return (
    change.test(body) &&
    amount.test(body) &&
    !exclude.test(body) &&
    !/\b(?:goal|goals|target|targets|aim|aiming|expected|planned|projected|targeted|potential|could|would|team|they|forecasted|estimated|proposed|hypothetical|unverified|didn't|never|without)\b/i.test(
      body,
    )
  );
}
function classify(body: string, bullet: boolean): WritingLine['rule'] | undefined {
  if (body.length > 700 || exclude.test(body)) return;
  const length = body.split(/\s+/).length;
  if (length < 3) return;
  if (
    /^(?:I (?:was )?)?(?:responsible for|duties included|helped (?:with|to)|worked on|assisted with|tasked with)\b/i.test(
      body,
    )
  )
    return 'duty';
  if (length >= 36) return 'dense';
  if (hasMeasuredOutcome(body)) return 'impact';
  if (
    /\b(?:resulting in|led to|so that|enabled|helped|allowing|to support|to identify|informed)\b/i.test(
      body,
    ) ||
    change.test(body)
  )
    return;
  if (/^(?:shared|presented|reported|delivered|communicated|briefed)\b/i.test(body)) return 'briefing';
  if (/\bdashboards?\b/i.test(body)) return 'dashboard';
  if (/\bforecast(?:s|ing)?\b/i.test(body)) return 'forecast';
  if (/^(?:served|handled|responded|resolved|supported|assisted)\b/i.test(body)) return 'service';
  if (/^(?:built|created|designed|implemented|developed|wrote|automated|deployed|maintained)\b/i.test(body))
    return 'build';
  if (bullet && !amount.test(body) && length < 16 && !/\d{4}|[|]/.test(body)) return 'scope';
}

export function inspectWriting(text: string, detailed = false): WritingLine[] {
  const all: WritingLine[] = [];
  const seen = new Set<string>();
  const selected = new Map<WritingLine['rule'], WritingLine>();
  const counts = { experience: 0, projects: 0 };
  let section: string | undefined;
  for (const [index, raw] of text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .entries()) {
    const head = sectionName(raw);
    if (head) {
      section = head;
      continue;
    }
    if (section !== 'experience' && section !== 'projects') continue;
    const bullet = marker.test(raw) ? ++counts[section] : 0;
    const rule = classify(raw.replace(marker, ''), !!bullet);
    if (detailed && rule && all.length < 100) {
      const key = raw
        .replace(marker, '')
        .normalize('NFKC')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/[.!?;]+$/, '')
        .trim();
      if (!seen.has(key)) all.push({ rule, span: index + 1, section, bullet });
      seen.add(key);
    }
    if (rule && !selected.has(rule)) selected.set(rule, { rule, span: index + 1, section, bullet });
  }
  if (detailed) return all.sort((a, b) => rules.indexOf(a.rule) - rules.indexOf(b.rule));
  const result = rules
    .flatMap((key) => (selected.has(key) && key !== 'impact' ? [selected.get(key)!] : []))
    .slice(0, 2);
  if (selected.has('impact')) result.push(selected.get('impact')!);
  return result;
}
