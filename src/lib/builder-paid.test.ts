// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { applicationFocus, reviewPaidDraft } from './builder-paid';
import { builderCheck } from './builder-check';
import { empty, position } from './builder-model';
import { comparison } from './builder-improvement';
import { cleanInput } from './builder-generation';
import { detailPrompt } from './builder-versions';
import { parseGeneration, generationRequest, generateSections } from './server/builder-generation';
import { taskOptions } from './builder-interview';
import { renderResume } from './builder-pdf';
import { extractResumePdf } from './server/ats-document';
const free = [
  'Prepared sales quotes.',
  'Cleaned and standardized over 50,000 customer and sales records using Excel.',
  'Removed duplicate entries and corrected inconsistent data. Improved data accuracy from 85% to 98%.',
  'Developed automated reporting templates. Reduced weekly reporting time by 40%.',
];
const merged = [
  'Cleaned and standardized over 50,000 customer and sales records in Excel, removing duplicates and correcting inconsistencies to raise data accuracy from 85% to 98%.',
  'Developed automated reporting templates that reduced weekly reporting time by 40%.',
  'Prepared sales quotes.',
];
const summary =
  'Project Manager with experience in data cleaning and automated reporting. Reduced weekly reporting time by 40%.';
const source = [
  'Prepared sales quotes.',
  free.slice(1).join(' '),
  'Checked customer requirements. Verified prices.',
];
const input = cleanInput({
  whole: true,
  target: 'Marketing Manager',
  mode: 'Advanced',
  focus: [],
  blocks: [{ id: 'job0', lines: source }],
});
const baseline = comparison([
  { id: 'summary', lines: [summary] },
  { id: 'job0', lines: free },
]);
const sections = [
  {
    id: 'job0',
    reason: 'impact',
    lines: [
      {
        text: 'Improved data accuracy from 85% to 98% by removing duplicates and correcting inconsistencies.',
        refs: ['job0:1'],
      },
      { text: 'Standardized and cleaned over 50,000 customer and sales records in Excel.', refs: ['job0:1'] },
      { text: 'Cut weekly reporting time by 40% with automated reporting templates.', refs: ['job0:1'] },
      {
        text: 'Checked customer requirements and verified prices when preparing sales quotes.',
        refs: ['job0:0', 'job0:2'],
      },
    ],
  },
  {
    id: 'summary',
    reason: 'profile',
    lines: [
      {
        text: 'Sales support experience spans preparing quotes, maintaining customer and sales data in Excel and automating weekly reports.',
        refs: ['job0:0', 'job0:1', 'job0:2'],
      },
    ],
  },
];
const valid = parseGeneration(input, JSON.stringify({ sections }));
it('distinguishes transferable skills from a job title and supports one grounded follow-up', () => {
  expect(applicationFocus(input)).toMatchObject({
    capabilityLed: true,
    direct: [],
    transferable: ['job0:0', 'job0:1'],
  });
  const d = {
    ...empty(),
    role: input.target,
    jobs: [{ ...position(), title: 'Project Manager', lines: source.slice(0, 2).join('\n') }],
  };
  const q = detailPrompt(d, '', [['job0:0', 'job0:1']]);
  expect(q?.choices).toContain('Verified prices');
  expect(q?.line).toBe(free[0]);
  expect(
    detailPrompt({ ...d, jobs: [{ ...d.jobs[0], lines: source.join('\n') }] }, '', [['job0:0', 'job0:2']]),
  ).toBeUndefined();
  expect(taskOptions('Project Manager', '').choices).toHaveLength(5);
  expect(generationRequest(input, 'offline', 'profile').messages[0].content).toContain('One editorial revision');
});
it('rejects unchanged, missing, copied or irrelevant profiles and accepts a supported transition', () => {
  expect(valid).toHaveLength(2);
  expect(reviewPaidDraft(input, valid, baseline)).toBeUndefined();
  const work = valid.filter((r) => r.id !== 'summary');
  expect(reviewPaidDraft(input, work, baseline)).toBe('profile');
  for (const text of [summary, free[1], merged[1]])
    expect(reviewPaidDraft(input, [...work, { ...valid[1], lines: [text] }], baseline)).toBe('profile');
  expect(reviewPaidDraft(input, [...work, { ...valid[1], refs: ['job0:2'] }], baseline)).toBe('relevance');
  expect(reviewPaidDraft(input, [{ id: 'job0', reason: 'impact', lines: merged }], baseline)).toBeTruthy();
  const unsafe = JSON.stringify({ sections }).replace('Sales support experience', 'Marketing Manager experience');
  expect(parseGeneration(input, unsafe)).toEqual([]);
});
it('does not demand extra experience for a single sparse entry', () => {
  const blocks = [{ id: 'job0', lines: ['Checked vendor invoices for duplicate charges.'] }];
  expect(
    reviewPaidDraft(
      { ...input, blocks },
      [
        {
          id: 'job0',
          reason: 'clarity',
          lines: ['Reviewed invoices to identify duplicate vendor billing entries.'],
        },
      ],
      comparison(blocks),
    ),
  ).toBeUndefined();
});
it('passes editorial feedback without sending private comparisons or previous outputs', async () => {
  const transport = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body));
    expect(payload.messages[0].content).toContain('One editorial revision');
    expect(payload.messages[1].content).not.toContain('baseline');
    return Response.json({ choices: [{ message: { content: JSON.stringify({ sections }) } }] });
  });
  expect(
    await generateSections(input, { DEEPSEEK_API_KEY: 'offline-fixture' }, transport, { retry: 'profile' }),
  ).toEqual(valid);
  expect(transport).toHaveBeenCalledOnce();
});
it('recognizes verification and standardization without treating a plan as a completed action', () => {
  const result = builderCheck(
    'WORK EXPERIENCE\n• Checked customer requirements and verified prices when preparing sales quotes.\n• Standardized customer records in Excel.',
  );
  expect(result.breakdown.find((x) => x.key === 'actions')?.points).toBe(25);
  expect(result.suggestions.some((x) => x.text.includes('Standardized'))).toBe(true);
  expect(result.suggestions.some((x) => x.text.includes('Checked customer'))).toBe(false);
  const studying = builderCheck('WORK EXPERIENCE\n• Checked study notes while preparing for the exam.');
  expect(studying.breakdown.find((x) => x.key === 'actions')?.points).toBe(0);
  const planned = builderCheck(
    'WORK EXPERIENCE\n• Planned to check customer requirements when preparing sales quotes.',
  );
  expect(planned.breakdown.find((x) => x.key === 'actions')?.points).toBe(0);
});
it.each([
  ['classic', free, 93],
  ['sales-impact', merged, 95],
] as const)(
  'reads wrapped lines in the actual %s PDF and explains missing points',
  async (theme, lines, score) => {
    const draft = {
      ...empty(theme),
      name: 'Test User',
      role: input.target,
      summary,
      contact: 'demo@example.org',
      skills: 'Project management',
      education: 'Sample College',
      jobs: [
        {
          title: 'Project Manager',
          company: 'Example',
          dates: 'Feb 2022 – Present',
          lines: lines.map((s) => '• ' + s).join('\n'),
        },
      ],
    };
    const pdf = await renderResume(draft, async () => {
      throw Error('unexpected font');
    });
    const result = builderCheck((await extractResumePdf(pdf.pdf, 30000)).text);
    expect(result.score).toBe(score);
    expect(result.breakdown.reduce((s, c) => s + c.points, 0)).toBe(score);
    expect(result.suggestions.some((s) => s.text === 'Prepared sales quotes.' && s.tip.includes('pricing'))).toBe(
      true,
    );
  },
);
