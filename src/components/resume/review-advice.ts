import type { EvidenceItem, ResumeScan } from '@/lib/resume-api';
import type { WritingLine } from '@/lib/resume-writing';

export const writingTips: Record<WritingLine['rule'], [string, string, string]> = {
  duty: [
    'Name your part in the work',
    'A responsibility can belong to a whole team. Replace the opening with the specific action you took.',
    '[Action you took] [deliverable] for [person or team] using [method].',
  ],
  dense: [
    'Put one result first',
    'This passage runs to at least 36 words. Lead with one outcome and move the second task to its own bullet if it matters.',
    '[Action] [deliverable] for [audience].',
  ],
  briefing: [
    'Show what the update helped someone decide',
    'What did the recipient do with the information? If you don’t know, describe the question you answered or what you checked next.',
    'Shared [finding] with [audience] to help them decide [specific question].',
  ],
  dashboard: [
    'Show how the dashboard was used',
    'Name the signal someone monitored and what they did when it changed. If you only built it, describe the check you designed.',
    'It highlighted [signal] for [specific decision or review].',
  ],
  forecast: [
    'Connect the forecast to a decision',
    'Which inputs did you use? Add the planning decision or how you checked accuracy against actuals.',
    'I checked [forecast] against [actual data] over [period].',
  ],
  service: [
    'Make the service concrete',
    'Pick one type of request. Say how you handled it and how you confirmed it was resolved.',
    '[Action] [issue type] by [method], then verified [outcome].',
  ],
  build: [
    'Show who used your work',
    'Identify the person or process this supported. Add the step that became easier, or explain how you tested the result.',
    '[Deliverable] helped [person] complete [task] by [method].',
  ],
  scope: [
    'Give this task context',
    'What did you personally deliver, and who relied on it? Use a real example or describe how often you did it.',
    '[Action] [specific output] for [audience] during [period].',
  ],
  impact: [
    'Keep this measurable result',
    'This line pairs a change with a figure. Keep the original unit and be ready to explain the baseline, timeframe and your own contribution.',
    '',
  ],
};

export function draftFor(row: WritingLine, quote?: string) {
  const text = quote?.replace(/^(?:[-•*]|\d+[.)])\s+/, '').replace(/[.。]+$/, '');
  if (!text || text.length > 135 || /[!?;]|\.\s+\w/.test(text)) return;
  const endings: Partial<Record<WritingLine['rule'], string>> = {
    briefing: ', highlighting [specific finding] to guide [decision].',
    dashboard: ', highlighting [signal] so [team] could [action].',
    forecast: ', using [data source] to guide [planning decision].',
    build: ', helping [user] complete [task].',
    service: ', checking [evidence] to confirm [outcome].',
    scope: ' for [who used it] to [purpose].',
  };
  const ending = endings[row.rule];
  return ending ? text + ending : undefined;
}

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
  if (scan.structure && !scan.structure.email && !scan.issues?.some((i) => i.id === 'contact_not_detected'))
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
  const template = /^python$/i.test(name)
    ? 'Used Python to [specific action] on [dataset], then verified the results against [source].'
    : /^(?:sql|r|excel|postgresql|sql server)$/i.test(name)
      ? 'Used ' + name + ' to [specific action] on [data source], then checked [output] against [reference].'
      : /^(?:tableau|power bi|looker)$/i.test(name)
        ? 'Built [report] in ' + name + ' so [team] could track [measure] and decide [next step].'
        : 'Used ' + name + ' to [task] for [audience], resulting in [observable change].';
  return [
    'If you used ' + name + ', show how in a role or project. A skills list alone doesn’t show what you did.',
    template,
  ];
}

export function differences(before: ResumeScan, after: ResumeScan) {
  const changes: [string, string][] = [];
  const a = before.structure,
    b = after.structure;
  if (a && b) {
    for (const [key, label] of [
      ['bullets', 'Bullet points'],
      ['numbers', 'Numeric signals'],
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
