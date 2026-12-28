import { mentions } from './ats-evidence';

// Check the facts attached to each reference. Professional prose need not
// be a subset of the applicant's vocabulary.
const risks = [
  /\b(?:led|leader|leadership|managed|supervised|directed|headed|oversaw|spearheaded|owned|architected|mentored)\b/i,
  /\b(?:senior|principal|director|head of|chief|executive|expert|specialist|experienced manager)\b/i,
  /\b(?:founded|co-founded|patented|invented|promoted|awarded)\b/i,
  /\b(?:certified|licensed|certification|degree|bachelor|master's|phd|mba)\b/i,
  /\b(?:launched|deployed|production|shipped|released)\b/i,
  /\b(?:profitable|revenue|profit|sales growth)\b/i,
  /\b(?:enterprise|global|worldwide|international|award-winning|industry-leading)\b/i,
  /\b(?:independently|solely|single-handedly|end-to-end)\b/i,
  /\b(?:caused|resulting in|led to|thereby|due to|as a result)\b/i,
];
const limits = [
  /\b(?:we|our|team|they|jointly|co-led|collaborated|collaborative)\b/i,
  /\b(?:assisted|helped|supporting|supported|assisting|contributed|participated|helping)\b/i,
  /\b(?:not|never|without|didn't|no)\b/i,
  // "Used schedules to plan staffing" describes the purpose of an action.
  // "Plan to schedule staff" describes intent, which must remain qualified.
  /\b(?:aimed|aiming|goal|(?<!\bto )plan|plans|planned|targeted|proposed|intended|seeking|aspiring)\b/i,
  /\b(?:possible|potential|estimated|expected|might|could|would|projected)\b/i,
  /\b(?:training|coursework|learning|studying|in progress)\b/i,
];
const tools = (s: string) => {
  const names = mentions(s);
  for (const generic of ['communication', 'project', 'project management', 'data analysis', 'teams', 'access'])
    names.delete(generic);
  for (const item of s.match(
    /\b(?:excel|react|python|javaScript|docker|typescript|kubernetes|mailchimp|zendesk|airtable|snowflake|pandas|redis|mongoDB|figma|graphql|postgresql|terraform|numpy|jira|git|node\.?js)\b/gi,
  ) || [])
    names.add(item.toLowerCase());
  return names;
};
const measures =
  /[$£€]?\d+(?:[.,]\d+)*(?:%|x|\+|k|m)?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million|billion)\b/gi;
const unit =
  /^\s*(ms|milliseconds?|seconds?|minutes?|hours?|days?|weeks?|months?|years?|customers?|clients?|people|patients?|agents?|employees?|engineers?|stores?|projects?|users?|orders?|teams?|accounts?|records?|tickets?|sites?|items?|requests?|kg|gb|tb)\b/i;
const metrics =
  /\b(?:accuracy|errors?|latency|costs?|revenue|sales|time|rates?|users?|visitors?|records?|tickets?|throughput|retention|conversion|profit|orders?|leads?|defects?|uptime|downloads?|response|requests?|returns?|engagement)\b/gi;
function amounts(s: string) {
  return [...s.toLowerCase().matchAll(measures)].map((m) => {
    const left = s
      .toLowerCase()
      .slice(0, m.index)
      .split(/[;!?]|\.\s/)
      .at(-1)!;
    const right = s.toLowerCase().slice(m.index! + m[0].length);
    const qualifier =
      left.match(
        /\b(over|under|almost|more than|less than|at least|at most|roughly|around|about|greater than|fewer than|up to|approximately|nearly)\s*$/,
      )?.[1] || '';
    const scale = qualifier
      .replace(/more than|greater than/, 'over')
      .replace(/less than|fewer than/, 'under')
      .replace(/roughly|around|approximately/, 'about')
      .replace(/nearly/, 'almost');
    const trend =
      left
        .match(
          /\b(?:reduc\w*|cuts?|lower\w*|decreas\w*|fell|down|increas\w*|rais\w*|grew|boost\w*|improv\w*|rose|up|sav(?:ed|ing))\b/g,
        )
        ?.at(-1) || '';
    const direction = /^(reduc|cut|lower|decreas|fell|down)/.test(trend)
      ? 'down'
      : trend.startsWith('sav')
        ? 'save'
        : trend
          ? 'up'
          : '';
    const metric = m[0].endsWith('%')
      ? left.match(metrics)?.at(-1) || right.slice(0, 46).match(metrics)?.[0] || ''
      : '';
    const countUnit = right.match(unit)?.[1] || '';
    const scopedDirection =
      /^(?:customers?|records?|users?|teams?|people|employees?|stores?|tickets?|projects?|clients?)$/.test(
        countUnit,
      ) && /\b(?:over|across|of|more than|using|processing|with)\s*$/.test(left)
        ? ''
        : direction;
    return [m[0], countUnit.replace(/s$/, ''), scale, metric, scopedDirection].join('|');
  });
}
function containsAll(all: string[], some: string[]) {
  const available = [...all];
  for (const item of some) {
    const index = available.indexOf(item);
    if (index < 0) return false;
    available.splice(index, 1);
  }
  return true;
}
const roots = (s: string) =>
  new Set(
    (s.toLowerCase().match(/[\p{L}][\p{L}\p{M}+#-]*/gu) || [])
      .filter(
        (w) =>
          w.length >= 3 &&
          !/^(the|and|for|with|using|from|into|their|that|this|our|through|have|was|had|work|experience|are|its)$/.test(
            w,
          ),
      )
      .map((w) => w.replace(/(?:ation|ing|ed|es|s)$/, '').slice(0, 6)),
  );

// A new branded technology or unsupported credential is not a stylistic edit.
const themes = [
  /\b(?:bugs?|defects?|debug\w*|faults?)\b/i,
  /\b(?:fix\w*|resolv\w*|repair\w*|correct\w*)\b/i,
  /\b(?:reports?|reporting|dashboards?)\b/i,
  /\b(?:clients?|customers?)\b/i,
  /\b(?:designed|created|produced|built|developed|implemented)\b/i,
  /\b(?:handled|processed|addressed|responded)\b/i,
  /\b(?:inquiries|questions|requests)\b/i,
];
export function plausibleClaim(source: string, after: string, target = '') {
  if (source === after) return true;
  if (
    target &&
    after.toLowerCase().includes(target.toLowerCase()) &&
    !source.toLowerCase().includes(target.toLowerCase()) &&
    /\b(?:engineer|administrator|analyst|manager|director|developer|designer|scientist|consultant|specialist|accountant|nurse|teacher|architect|coordinator|officer|executive|lead)\b/i.test(
      target,
    )
  )
    return false;
  if (/(?:\bTBD\b|lorem ipsum|[0-9][0-9 ()-]{7,}[0-9]|(?:linkedin|github)\.com)/i.test(after)) return false;
  if ([...risks, ...limits].some((re) => re.test(after) && !re.test(source))) return false;
  const known = tools(source);
  const proposed = tools(after);
  if ([...proposed].some((t) => !known.has(t))) return false;
  const original = source.toLowerCase();
  for (const match of after.matchAll(/\b(?:at|for|from|with|using|via)\s+([A-Z][\w-]+(?:\s+[A-Z][\w-]+)*)/g)) {
    if (!original.includes(match[1].toLowerCase()) && !tools(match[1]).size) return false;
  }
  for (const match of after.matchAll(/\b(?:[A-Z][A-Z0-9+#]{1,}|[A-Za-z]+[A-Z][a-zA-Z]+)\b/g)) {
    if (!original.includes(match[0].toLowerCase()) && !known.has(match[0].toLowerCase())) return false;
  }
  const a = amounts(source),
    b = amounts(after);
  if (!containsAll(a, b)) return false;
  // An inventory task and unrelated sales figures can share a role and refs.
  // Check the metric against the actual inventory sentence, not the whole role.
  const inventory = /\b(?:inventory|stock|warehouse|skus?)\b/i;
  const statements = (text: string) => text.split(/(?<=[.!?;])\s+/);
  if (b.length && inventory.test(after) && /\b(?:sales|customer|reporting)\b/i.test(source)) {
    const supported = statements(source).filter(line => inventory.test(line)).flatMap(amounts);
    for (const line of statements(after)) {
      if (inventory.test(line) && !containsAll(supported, amounts(line))) return false;
    }
  }
  for (const range of source.matchAll(/\bfrom\s+(\d[\d,.]*%?)\s+to\s+(\d[\d,.]*%?)/gi)) {
    if (
      b.some((x) => x.startsWith(range[1] + '|') || x.startsWith(range[2] + '|')) &&
      !after.toLowerCase().includes(range[0].toLowerCase())
    )
      return false;
  }
  // Keep attribution on claims, including summary-only uses of a team's result.
  if (limits.some((re) => re.test(source) && !re.test(after))) return false;
  const before = roots(source);
  const shared = [...roots(after)].some((w) => before.has(w));
  return (
    shared ||
    themes.filter((r) => r.test(source) && r.test(after)).length >= 2 ||
    !!b.length ||
    (known.size > 0 && proposed.size > 0) ||
    (/[\u3400-\u9fff]/.test(source) && /[\u3400-\u9fff]/.test(after))
  );
}

// Aggregate once per original block to allow repeated citations when a long
// input becomes several bullets. Duplicated input can be accounted for once.
export function coversEvidence(lines: string[], after: string[]) {
  const distinct = [...new Set(lines.map((l) => l.trim()))];
  const numbers = distinct.flatMap(amounts);
  const output = after.flatMap(amounts);
  if (numbers.length !== output.length || !containsAll(output, numbers)) return false;
  const outputText = after.join(' ');
  // A list of citations alone should not hide the loss of a distinct task.
  const keyFacts = [
    /\b(?:bugs?|defects?|debug\w*|faults?)\b/i,
    /\b(?:invoices?|invoicing|billing)\b/i,
    /\b(?:prototyp\w*|mockups?)\b/i,
    /\b(?:dashboards?|dashboarding)\b/i,
  ];
  if (keyFacts.some((re) => distinct.some((l) => re.test(l)) && !re.test(outputText))) return false;
  const kept = tools(outputText);
  return [...tools(distinct.join(' '))].every((t) => kept.has(t));
}
