import type { EvidenceItem, ResumeScan } from '@/lib/resume-api';
import type { WritingLine } from '@/lib/resume-writing';

export function location(row: WritingLine) {
  return (
    (row.section === 'experience' ? 'Experience' : 'Projects') +
    (row.bullet ? ' · Bullet ' + row.bullet : ' · Text line ' + row.span)
  );
}

const issueTips: Record<string, [string, string]> = {
  contact_not_detected: [
    'Make it easy to contact you',
    'Neither an email nor a phone number appeared in the extracted text. Put a current email below your name in the document body and verify it in the extracted resume.',
  ],
  limited_detail: [
    'Check the text we could read',
    'We extracted fewer than 300 characters. Review the extracted resume. If a section is missing, export a selectable PDF or a DOCX with the text in the document body.',
  ],
  missing_experience_heading: [
    'Check the Experience heading',
    'If you have work history, put “Experience” on a line above the first role, followed by employer and dates. For project-only resumes, keep an accurate Projects heading.',
  ],
  missing_education_heading: [
    'Label your education clearly',
    'If you included studies, put “Education” on its own line above the qualification and school. Mark incomplete study with an expected date only if known.',
  ],
};
export function checks(scan: ResumeScan) {
  const rows = (scan.issues || []).map((i) => issueTips[i.id] || [i.title, i.detail]);
  if (
    scan.structure &&
    !scan.structure.email &&
    !scan.structure.phone &&
    !scan.issues?.some((i) => i.id === 'contact_not_detected')
  )
    rows.unshift([
      'Check your email address',
      'No email was detected. Put it under your name as selectable text and verify the extracted text.',
    ]);
  return rows.sort(
    ([a], [b]) => Number(/contact|email|could read/.test(b)) - Number(/contact|email|could read/.test(a)),
  );
}

export function jobAdvice(r: EvidenceItem, name: string) {
  const supported = r.state === 'supported';
  if (r.rationale.startsWith('There is evidence of using this tool'))
    return ['Keep the existing example. Add the specific task only if you performed it.'];
  if (/denies|conflicting|limits or|personally performed|learning, planned/i.test(r.rationale))
    return [
      'Keep the claim accurate. Separate coursework, team contributions and completed work, and leave out anything you did not do.',
    ];
  if (r.kind === 'degree')
    return [
      supported
        ? 'Keep the exact degree title, field and institution together under Education.'
        : 'Compare the field listed in Education with the posting. Spell out the degree and major exactly as awarded. If still studying, mark it as in progress.',
    ];
  if (r.kind === 'tenure')
    return [
      supported
        ? 'Keep the duration next to the skill and verify it against your role dates.'
        : 'List start and end months beside each relevant role. Count only time spent on the required work, without double-counting overlapping roles.',
    ];
  if (r.kind === 'credential')
    return ['Use the exact credential name and issuer. Add its current status only if you can verify it.'];
  if (supported)
    return [
      'Keep this example close to the relevant role. If the tool was essential, explain why you chose it or what changed.',
    ];
  if (r.importance === 'preferred' && r.state === 'missing_evidence')
    return [
      'Optional for this posting. Prioritize required skills. Omit ' + name + ' if you haven’t used it.',
    ];
  if (r.kind !== 'skill' || (r.state === 'ambiguous' && !r.rationale.startsWith('Mentioned,')))
    return ['Check the full wording in the posting before changing your resume.'];
  if (r.state === 'missing_evidence')
    return [
      'Check for a different name or abbreviation in your resume. Only add ' +
        name +
        ' if you have a real example. Otherwise leave this gap visible.',
    ];
  const prompt = /^python$/i.test(name)
    ? 'What data did you work with in Python, and what did you do to it?'
    : /^(?:sql|r|excel|postgresql|sql server)$/i.test(name)
      ? 'Which dataset did you use ' + name + ' on, and what question did you answer?'
      : /^(?:tableau|power bi|looker)$/i.test(name)
        ? 'What did your ' + name + ' report help someone track?'
        : 'What did you personally create or change using ' + name + '?';
  return ['Use a real example from work or a project. Leave it out if you haven’t done this.', prompt];
}

export function differences(before: ResumeScan, after: ResumeScan) {
  const changes: [string, string][] = [];
  const a = before.structure,
    b = after.structure;
  const diff = after.revision;
  if (diff?.reordered) changes.push(['Resume text', 'Lines reordered']);
  if (diff && (diff.added || diff.removed)) {
    const describe = (count: number, lines?: number[]) =>
      count <= 4 && lines?.length === count ? 'Line ' + lines.join(', ') : count + ' lines';
    if (diff.removed) changes.push(['Original · removed or revised', describe(diff.removed, diff.oldLines)]);
    if (diff.added) changes.push(['Revision · new or updated', describe(diff.added, diff.newLines)]);
  }
  if (before.quality && after.quality) {
    for (const [key, label] of [
      ['examples', 'Action examples'],
      ['purpose', 'Purpose or outcome'],
      ['duplicates', 'Repeated statements'],
    ] as const)
      if (before.quality[key] !== after.quality[key])
        changes.push([label, before.quality[key] + ' → ' + after.quality[key]]);
  }
  if (a && b && before.rulesVersion === after.rulesVersion) {
    for (const [key, label] of [
      ['bullets', 'Bullet points'],
      ['numbers', after.quality ? 'Measured outcomes' : 'Numeric signals'],
    ] as const)
      if (a[key] !== b[key]) changes.push([label, a[key] + ' → ' + b[key]]);
    if (a.email !== b.email) changes.push(['Email', b.email ? 'Now detected' : 'No longer detected']);
    const added = b.sections.filter((s) => !a.sections.includes(s));
    const removed = a.sections.filter((s) => !b.sections.includes(s));
    if (added.length) changes.push(['New sections', added.join(', ')]);
    if (removed.length) changes.push(['Sections no longer detected', removed.join(', ')]);
  }
  if (after.jobDescriptionStatus === 'AVAILABLE' && before.jobDescriptionStatus === 'AVAILABLE') {
    const key = (r: EvidenceItem) => JSON.stringify([r.kind, r.label.toLowerCase(), r.importance]);
    const prior = new Map(before.evidence?.map((r) => [key(r), r]));
    const groups = new Map<string, string[]>();
    for (const item of after.evidence || []) {
      const previous = prior.get(key(item));
      prior.delete(key(item));
      if (previous?.state === 'supported' && item.state === 'supported') continue;
      const label = !previous
        ? 'Newly checked'
        : item.state === 'supported'
          ? 'Now supported'
          : previous.state === 'supported'
            ? 'Lost support'
            : item.state === 'ambiguous' && previous.state === 'missing_evidence'
              ? 'Now mentioned · verify'
              : item.state === 'missing_evidence' && previous.state !== 'missing_evidence'
                ? 'No longer found'
                : item.importance === 'preferred'
                  ? 'Optional · still open'
                  : 'Still needs review';
      groups.set(label, [...(groups.get(label) || []), display(item)]);
    }
    if (prior.size) groups.set('No longer checked', [...prior.values()].map(display));
    for (const [key, names] of groups) changes.push([key, names.join(', ')]);
  }
  return changes;
}

const terms: Record<string, string> = {
  'a/b testing': 'A/B testing',
  sql: 'SQL',
  'power bi': 'Power BI',
  'amazon web services': 'Amazon Web Services',
  'sql server': 'SQL Server',
  postgresql: 'PostgreSQL',
  javascript: 'JavaScript',
  'node.js': 'Node.js',
  typescript: 'TypeScript',
  'c++': 'C++',
  'c#': 'C#',
  sap: 'SAP',
  quickbooks: 'QuickBooks',
  autocad: 'AutoCAD',
  'microsoft word': 'Microsoft Word',
};
export function display(item: EvidenceItem) {
  return terms[item.label] || item.label.replace(/^[a-z]/, (c) => c.toUpperCase());
}
