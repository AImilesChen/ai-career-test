import { isPossiblePhoneNumber } from 'libphonenumber-js/min';
import { sectionName } from '../resume-headings';
import { inspectWriting, hasMeasuredOutcome } from '../resume-writing';
import { skillSignals, workAction } from './ats-evidence';

export const ATS_RULES = 'ats-d-v4.0';
const marker = /^(?:[-•*]|\d+[.)])\s+/;
function phoneIn(text: string) {
  for (const line of text.split(/\r?\n/).slice(0, 80)) {
    if (line.length > 700) continue;
    for (const [number] of line.matchAll(/\+?\(?\d[\d(). \t-]{6,23}\d/g)) {
      if (/^(?:19|20)\d\d\s*-\s*(?:19|20)\d\d$/.test(number)) continue;
      if (isPossiblePhoneNumber(number, 'US')) return true;
    }
  }
  return false;
}
const plan =
  /\b(?:goal|goals|target|targets|aim|aiming|expected|planned|projected|targeted|potential|could|would|plan|hoping|intend|seeking|aspire)\b/i;
const purpose =
  /\b(?:to (?:help|inform|support|improve|raise|increase|lower|reduce|identify|track|monitor|enable|guide|measure|prevent)|(?:when|while) (?:preparing|creating|processing|delivering|issuing)\s+\w+|for (?!\d)|so that|resulting in|enabled|helped|informed|saved|reduced|increased|improved|cut|grew|lowered|shortened|accelerated|eliminated|streamlined|prevented)\b/i;
const roleDate = /\b(?:19|20)\d{2}\b/;
export function analyzeStructure(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const headings = new Set<string>(),
    seen = new Set<string>();
  const contact = { email: /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/.test(text), phone: phoneIn(text) };
  let section: string | undefined,
    dated = false,
    work = false,
    bullets = 0,
    duplicates = 0,
    examples = 0,
    measured = 0,
    context = 0,
    goals = 0,
    unique = 0;
  const observations: {
    span: number;
    signal: 'duplicate' | 'goal' | 'measured' | 'context' | 'action' | 'unclear';
  }[] = [];
  function record(span: number, signal: (typeof observations)[number]['signal']) {
    if (observations.length < 100) observations.push({ span, signal });
  }
  let continuationUntil = -1;
  for (const [i, line] of lines.entries()) {
    if (i <= continuationUntil) continue;
    const head = sectionName(line);
    if (head) {
      section = head;
      headings.add(head);
      if (!line.includes(':')) continue;
    }
    if (marker.test(line)) bullets++;
    if (section !== 'experience' && section !== 'projects') continue;
    let body = (head ? line.slice(line.indexOf(':') + 1) : line).replace(marker, '').trim();
    // PDF extraction can split one bullet between the action and its purpose.
    // Keep source line indexes intact for evidence links in the ATS report.
    if (marker.test(line)) {
      for (let j = i + 1; j < Math.min(i + 6, lines.length); j++) {
        const tail = lines[j];
        if (
          /[.!?]$/.test(body) ||
          !/^(?:[a-z]|[0-9.,]+%)/.test(tail) ||
          sectionName(tail) ||
          marker.test(tail) ||
          /@|https?:\/\//i.test(tail) ||
          body.length + 1 + tail.length > 700 ||
          (/^(?:[a-z]+ed|built|led|ran|wrote|cut)\b/.test(tail) && workAction(tail))
        )
          break;
        body += ' ' + tail;
        continuationUntil = j;
      }
    }
    if (!body || body.length > 700 || /@|https?:\/\//i.test(body)) continue;
    const marked = marker.test(line);
    if (roleDate.test(body)) dated = true;
    if (!/\p{L}/u.test(body)) continue;
    work = true;
    if (!marked && !workAction(body) && !plan.test(body) && !/^responsible for\b/i.test(body)) continue;
    const key = body
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[.!?;]+$/, '')
      .trim();
    if (seen.has(key)) {
      duplicates++;
      record(i + 1, 'duplicate');
      continue;
    }
    seen.add(key);
    unique++;
    const goal = plan.test(body);
    const sentences = body.split(/[.!?;]\s+/);
    const actions = sentences.filter(
      (s) =>
        !plan.test(s) &&
        workAction(s) &&
        s.split(/\s+/).length >= 3 &&
        !/^(?:responsible for|duties included|tasked with)\b/i.test(s),
    );
    const outcome = actions.some(hasMeasuredOutcome);
    const contextual = outcome || actions.some((s) => purpose.test(s));
    if (goal) goals++;
    if (actions.length) examples++;
    if (contextual) context++;
    if (outcome) measured++;
    record(
      i + 1,
      outcome ? 'measured' : contextual ? 'context' : actions.length ? 'action' : goal ? 'goal' : 'unclear',
    );
  }
  const quality = {
    unique,
    examples,
    purpose: context,
    duplicates,
    goals,
    observations,
    ...skillSignals(text),
  };
  // These are evidence and organization checks. Extra sections, numbers and volume earn no points.
  const checks = [
    { key: 'contact', points: contact.email || contact.phone ? 20 : 0, max: 20 },
    { key: 'work', points: work ? 20 : 0, max: 20 },
    { key: 'dates', points: work && dated ? 10 : 0, max: 10 },
    { key: 'actions', points: unique ? Math.round((25 * examples) / unique) : 0, max: 25 },
    { key: 'context', points: unique ? Math.round((15 * context) / unique) : 0, max: 15 },
    { key: 'distinct', points: unique && !duplicates ? 10 : 0, max: 10 },
  ];
  const score = checks.reduce((sum, item) => sum + item.points, 0);
  const issues: Array<{ code: string; severity: 'warning' | 'info'; message: string }> = [];
  if (!contact.email && !contact.phone)
    issues.push({
      code: 'contact_not_detected',
      severity: 'warning',
      message: 'No email or phone number was detected.',
    });
  if (!work)
    issues.push({
      code: 'missing_experience_heading',
      severity: 'warning',
      message: 'Check the label and content of Experience or Projects.',
    });
  if (work && !dated)
    issues.push({
      code: 'dates_unconfirmed',
      severity: 'info',
      message:
        'We could not find a separate year or date range for your work or projects. Check the extracted text.',
    });
  if (duplicates)
    issues.push({
      code: 'repeated_content',
      severity: 'warning',
      message:
        'Check repeated statements in your experience or projects. Keep distinct contributions for each role.',
    });
  if (work && !examples)
    issues.push({
      code: 'no_action_found',
      severity: 'info',
      message:
        'We could not identify an action and its object. Check the extracted text and describe one task you performed.',
    });
  if (text.trim().length < 300)
    issues.push({
      code: 'limited_detail',
      severity: 'info',
      message: 'The resume contains limited extractable detail.',
    });
  return {
    rulesVersion: ATS_RULES,
    scoreKind: 'structure',
    score,
    checks,
    quality,
    sections: [...headings],
    contactDetected: contact,
    issues,
    writing: inspectWriting(text, true),
    metrics: {
      characters: text.length,
      words: text
        .trim()
        .split(/\s+/)
        .filter((w) => /[\p{L}\p{N}]/u.test(w)).length,
      bullets,
      quantifiedStatements: measured,
    },
  };
}
