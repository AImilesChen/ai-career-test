// @vitest-environment node
import { it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { empty, plain, readDraft, position } from './builder-model';
import { newPhrases, revisionHighlight } from './builder-highlights';
import { buildBuilderDocx } from './resume-docx';
import { extractDocxText } from './server/resume-pipeline';
import { renderResume } from './builder-pdf';
import { extractResumePdf } from './server/ats-document';
import { noSignals } from './builder-guide';
import { cleanInput, outline, writingBlocks } from './builder-generation';
import { comparison, meaningfulRewrite } from './builder-improvement';
import { versionChanges } from './builder-versions';
import { plausibleClaim } from './server/builder-claims';
import { parseGeneration } from './server/builder-generation';
import { organizeSections } from './builder-evidence';
import { fitResume } from './builder-finish';
import type { Stage } from './builder-strategy';

// Independent offline responses exercise the full post-provider contract, not model quality.
const jobs = [
  [
    'Software Engineer',
    'Fixed application bugs in password reset and tested the fix.',
    'Resolved password reset defects and verified the corrected application behavior.',
  ],
  [
    'Accountant',
    'Checked vendor invoices for duplicate charges.',
    'Reviewed invoices to identify duplicate vendor billing entries.',
  ],
  [
    'Operations Coordinator',
    'Prepared weekly shift schedules for store staff based on employee availability.',
    'Mapped employee availability to weekly shifts to plan staffing for the store.',
  ],
  [
    'Customer Support Agent',
    'Answered customer questions about returns.',
    'Explained return procedures in response to customer inquiries.',
  ],
  [
    'Data Analyst',
    'Checked sales records in Excel for duplicates.',
    'Identified duplicate sales entries by reviewing records in Excel.',
  ],
  [
    'UX Designer',
    'Tested a library search prototype with students.',
    'Evaluated how students searched the library using a prototype.',
  ],
  [
    'Marketing Coordinator',
    'Prepared email campaigns for new subscribers.',
    'Created onboarding emails for campaigns targeting new subscribers.',
  ],
  [
    'Learning Coordinator',
    'Trained new hires on opening procedures.',
    'Guided new hires through opening procedures during onboarding.',
  ],
];
const profiles: Stage[] = ['student', 'graduate', 'transition', 'professional', 'lead', 'expert'];
const tests = jobs.flatMap(([role, raw, rewrite], i) =>
  ['project', 'job', 'history'].map((kind, j) => ({
    role,
    raw,
    rewrite,
    kind,
    stage: j === 0 ? profiles[i % 2] : j === 1 ? profiles[2 + (i % 2)] : profiles[4 + (i % 2)],
  })),
);
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
it.each(tests)(
  '$role / $kind / $stage: comparison, PDF and editable Word agree',
  async ({ role, raw, rewrite, kind, stage }) => {
    const long = kind === 'history',
      project = kind === 'project';
    const source = readDraft({
      ...empty(),
      name: 'Robin Lee',
      role,
      contact: 'robin@example.org',
      education: 'BA | Example College',
      skills: 'Communication, Scheduling',
      projects: project ? 'Practical assignment\n• ' + raw : '',
      jobs: project
        ? [position()]
        : Array.from({ length: long ? 9 : 1 }, (_, i) => ({
            title: role,
            company: 'Office ' + (i + 1),
            dates: 2024 - i + ' - ' + (2025 - i),
            lines:
              '• ' +
              raw +
              (long
                ? '\n• Reviewed weekly requests and documented open questions for the next shift.\n• Prepared the monthly review of work completed across 12 sites.'
                : ''),
          })),
    });
    const task = outline(source, 'Advanced', role, noSignals, stage);
    const input = cleanInput({ ...task.input, whole: true });
    const sections = input.blocks.map((b) => ({
      id: b.id,
      reason: project ? 'project' : 'clarity',
      lines: b.lines.map((text, i) => ({ text: i === 0 ? rewrite : text, refs: [b.id + ':' + i] })),
    }));
    const revisions = parseGeneration(input, JSON.stringify({ sections }));
    expect(revisions).toHaveLength(sections.length);
    expect(meaningfulRewrite(input, revisions, comparison(input.blocks))).toBe(true);
    const merged = task.merge(source, revisions).version;
    const enriched = organizeSections(merged, stage, [], writingBlocks(source).blocks);
    const render = (draft: typeof source) =>
      renderResume(draft, async () => {
        throw Error('Unexpected font');
      });
    const ready = readDraft(await fitResume(enriched, stage, [], true, async (d) => (await render(d)).pages));
    const highlight = revisionHighlight(source, ready);
    expect(highlight.example?.text).toBe(rewrite);
    expect(versionChanges(source, ready).some((c) => c.before.includes(raw) && c.after.includes(rewrite))).toBe(
      true,
    );
    const pdf = await render(ready);
    if (long) expect(pdf.pages.length).toBeGreaterThan(1);
    for (const page of pdf.pages) {
      const texts = page.filter((t) => t.text?.trim());
      expect(texts.length).toBeGreaterThan(1);
      expect(texts.every((t) => t.x >= 14 && t.x + (t.length || 0) <= 600 && t.y >= 32 && t.y < 790)).toBe(true);
    }
    const pdfText = compact((await extractResumePdf(pdf.pdf, 24000, 'builder')).text);
    const word = buildBuilderDocx(ready);
    expect(extractDocxText(word)).toBe(plain(ready));
    const xml = strFromU8(unzipSync(word)['word/document.xml']);
    expect(xml).toContain('<w:pBdr>');
    expect(xml).toContain('<w:b/>');
    for (const text of [
      rewrite,
      role,
      'Robin Lee',
      'Example College',
      ...(long ? ['Office 9', '12 sites'] : []),
    ]) {
      expect(pdfText).toContain(compact(text));
    }
    expect(pdfText).not.toContain(compact(raw));
  },
  15000,
);
it('does not allow a future plan to become a completed achievement', () => {
  expect(plausibleClaim('Plan to schedule store staff.', 'Scheduled store staff.')).toBe(false);
  expect(plausibleClaim('Planned to hire employees.', 'Reviewed records to plan employee shifts.')).toBe(false);
});
it('does not count rearranging the same scheduling facts as a paid rewrite', () => {
  const task = outline(
    { ...empty(), jobs: [{ ...position(), lines: 'Prepared weekly shift schedules for store staff.' }] },
    'Advanced',
    'Operations Coordinator',
    noSignals,
    'professional',
  );
  const input = cleanInput({ ...task.input, whole: true });
  const sections = [
    {
      id: 'job0',
      reason: 'clarity',
      lines: [{ text: 'Coordinated store staffing through weekly shift schedules.', refs: ['job0:0'] }],
    },
  ];
  expect(
    meaningfulRewrite(input, parseGeneration(input, JSON.stringify({ sections })), comparison(input.blocks)),
  ).toBe(false);
});
it('prioritizes quantified outcomes and never quotes a renamed project heading', () => {
  const d = { ...empty(), projects: 'Campus project\n• Reviewed a roster.' };
  const next = { ...d, projects: 'Campus project in 2024\n• Reviewed a roster.' };
  expect(revisionHighlight(d, next).example).toBeUndefined();
  expect(
    revisionHighlight(d, {
      ...next,
      jobs: [{ ...position(), lines: 'Reviewed 700 records.\nCut reporting time by 40%.' }],
    }).example?.text,
  ).toBe('Cut reporting time by 40%.');
});
it('does not take credit for reordered lines or renamed skill groups', () => {
  const d = {
    ...empty(),
    jobs: [{ ...position(), lines: '• Designed a prototype.\n• Reviewed surveys.' }],
    skills: 'Excel, SQL',
  };
  const next = {
    ...d,
    jobs: [{ ...position(), lines: 'Reviewed surveys.\nDesigned a prototype.' }],
    skills: 'Spreadsheets: Excel\nData: SQL',
  };
  expect(revisionHighlight(d, next)).toEqual({ example: undefined, added: [] });
});
it('quotes the best relevant change and keeps the original characters in the comparison', () => {
  const d = { ...empty(), role: 'Software Engineer' };
  const next = {
    ...d,
    skills: 'Web: HTML, CSS',
    jobs: [{ ...position(), lines: 'Processed 50,000 sales records.\nFixed password reset defects.' }],
  };
  expect(revisionHighlight(d, next)).toMatchObject({
    example: { text: 'Fixed password reset defects.' },
    added: ['HTML', 'CSS'],
  });
  const after = 'SQL & 42% • React / C++\n陈 李';
  const words = newPhrases('SQL', after);
  expect(words.map((p) => p.value).join('')).toBe(after);
  expect(words.some((p) => p.newWord && p.value === 'React')).toBe(true);
  expect(words.some((p) => p.newWord && p.value.includes('SQL'))).toBe(false);
});
it('Word handles private XML characters and non-English text without inserting markup', () => {
  const d = {
    ...empty('tech'),
    name: '陈 & Robin',
    summary: 'Design <plan> & review.',
    education: '学校',
    contact: 'user@example.org',
  };
  expect(extractDocxText(buildBuilderDocx(d))).toBe(plain(d));
});
