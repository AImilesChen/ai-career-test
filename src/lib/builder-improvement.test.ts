// @vitest-environment node
import { it, expect } from 'vitest';
import { empty, position } from './builder-model';
import { cleanInput, writingBlocks } from './builder-generation';
import { comparison, meaningfulRewrite, readComparison } from './builder-improvement';
import { detailPrompt, linkDetail, withDetails } from './builder-versions';
import { generationRequest, parseGeneration } from './server/builder-generation';

const draft = {
  ...empty(),
  role: 'Software Engineer',
  jobs: [
    {
      ...position(),
      company: 'Example',
      title: 'Engineer',
      lines: '• Prepared sales reports.\n• Fixed application bugs.\n• Reduced weekly reporting time by 40%.',
    },
  ],
};
const job = 'Required: Excel reports and automated reporting.';
it('finds the sparse role-related line even in a long data-heavy role', () => {
  const prompt = detailPrompt(draft, job);
  expect(prompt).toMatchObject({ ref: 'job0:1', question: 'What did you fix, and how did you check it?' });
  const answer = 'Checked the password reset form and added a regression test.';
  const enriched = withDetails(draft, prompt, [answer]);
  const groups = linkDetail([], prompt, draft, enriched);
  expect(groups).toEqual([['job0:1', 'job0:3']]);
  expect(writingBlocks(enriched).blocks[0].lines[3]).toBe(answer);
  expect(detailPrompt(enriched, job, groups)?.ref).toBe('job0:0');
  expect(draft.jobs[0].lines).not.toContain(answer);
  expect(withDetails(draft, prompt, ['  '])).toBe(draft);
  expect(linkDetail([], prompt, draft, draft)).toEqual([]);
});
it('links to the right job and does not repeat a prior answer', () => {
  const d = {
    ...empty(),
    jobs: [
      { ...position(), lines: 'Updated reports.\nBuilt a report for weekly inventory reviews.' },
      { ...position(), lines: 'Answered customer questions.' },
    ],
  };
  const prompt = detailPrompt(d, '', [['job0:0', 'job0:1']]);
  expect(prompt?.ref).toBe('job1:0');
  expect(prompt?.question).toMatch(/customer/);
  const more = withDetails(d, prompt, ['Explained the return policy.']);
  expect(linkDetail([], prompt, d, more)).toEqual([['job1:0', 'job1:1']]);
  expect(more.jobs[0]).toBe(d.jobs[0]);
});
it('ties an answer to the correct project and preserves the headers', () => {
  const d = {
    ...empty(),
    projects: 'First project\n• Reduced errors by 20%.\n\nSecond project\n• Designed a prototype.',
  };
  const prompt = detailPrompt(d);
  expect(prompt?.context).toBe('Second project');
  const more = withDetails(d, prompt, ['Tested it with classmates.']);
  expect(linkDetail([], prompt, d, more)).toEqual([['project1:0', 'project1:1']]);
  expect(writingBlocks(more).projects.map((p) => p.header)).toEqual([['First project'], ['Second project']]);
});
it('does not let an unrelated answer about reporting hide an engineering gap', () => {
  const d = {
    ...draft,
    jobs: [
      {
        ...draft.jobs[0],
        lines: 'Fixed application bugs.\nI created automated reports and improved accuracy by 14%.',
      },
    ],
  };
  expect(detailPrompt(d, job, [['job0:0', 'job0:1']])?.ref).toBe('job0:0');
});
const input = cleanInput({
  mode: 'Advanced',
  whole: true,
  target: draft.role,
  focus: [],
  blocks: writingBlocks(draft).blocks,
});
const result = (lines: string[], id = 'job0') => ({ id, lines, reason: 'clarity' });
const lines = input.blocks[0].lines;
const baseline = comparison(input.blocks);
it.each(
  [
    [...lines].reverse(),
    ['Resolved application defects.', 'Wrote sales reports.', 'Cut weekly reporting time by 40%.'],
    ['Successfully fixed application bugs. Prepared sales reports and reduced weekly reporting time by 40%.'],
    ['Prepared sales reports.', 'Fixed application bugs.', 'Reduced weekly reporting time by 40% using reports.'],
  ].map((rows) => ({ rows })),
)('declines cosmetic edits: $rows', ({ rows }) => {
  expect(meaningfulRewrite(input, [result(rows)], baseline)).toBe(false);
});
it('does not count a new section of recycled statistics as a whole rewrite', () => {
  expect(
    meaningfulRewrite(
      input,
      [
        result(
          ['Reporting professional with strong sales reports. Reduced weekly reporting time by 40%.'],
          'summary',
        ),
      ],
      baseline,
    ),
  ).toBe(false);
});
it('compares the output to the current version even if raw answers were very different', () => {
  const improved = result([
    'Resolved defects affecting application functionality.',
    'Shortened the weekly reporting cycle by 40%.',
    'Prepared sales reports.',
  ]);
  expect(meaningfulRewrite(input, [improved], comparison([improved]))).toBe(false);
  expect(meaningfulRewrite(input, [improved], baseline)).toBe(true);
  expect(meaningfulRewrite(input, [result(lines)], comparison([improved]))).toBe(false);
  expect(meaningfulRewrite({ ...input, whole: undefined }, [result(lines)], baseline)).toBe(true);
});
it('allows a professional synthesis grounded in a new detail, not simply pasting the answer', () => {
  const d = { ...draft, jobs: [{ ...draft.jobs[0], lines: 'Fixed application bugs.' }] };
  const q = detailPrompt(d);
  const plus = withDetails(d, q, ['I corrected a password reset error and wrote a regression test.']);
  const data = cleanInput({ ...input, blocks: writingBlocks(plus).blocks, followUps: linkDetail([], q, d, plus) });
  const current = comparison(writingBlocks(d).blocks);
  expect(meaningfulRewrite(data, [result([data.blocks[0].lines.join(' ')])], current)).toBe(false);
  const revisions = parseGeneration(
    data,
    JSON.stringify({
      sections: [
        {
          id: 'job0',
          reason: 'clarity',
          lines: [
            {
              text: 'Resolved a defect in the application’s password reset flow and added a regression test to cover the fix.',
              refs: ['job0:0', 'job0:1'],
            },
          ],
        },
      ],
    }),
  );
  expect(meaningfulRewrite(data, revisions, current)).toBe(true);
  expect(generationRequest(data, 'offline').messages[1].content).not.toContain('baseline');
});
it('validates the comparison without copying private fields or prose into it', () => {
  expect(JSON.stringify(baseline)).not.toMatch(/Example|Engineer|application/);
  expect(readComparison(undefined, input)).toEqual(baseline);
  expect(readComparison(baseline, input)).toEqual(baseline);
  for (const invalid of [
    null,
    {},
    [...baseline, ...baseline],
    [{ id: 'job0', lines: [['test']] }],
    [{ id: 'job0', lines: [[Infinity]] }],
  ])
    expect(() => readComparison(invalid, input)).toThrow();
});
