// @vitest-environment node
import { expect, it } from 'vitest';
import { generate } from './builder-studio';
import { answerRefs, originalMaterial } from './builder-material';
import { empty, position } from './builder-model';
import { declaredSkills } from './builder-content';
import { organizeSections } from './builder-evidence';
import { cleanInput, writingBlocks } from './builder-generation';
import { plausibleClaim } from './server/builder-claims';
import { generationRequest, parseGeneration } from './server/builder-generation';

const target = 'Software Engineer';
const raw = 'I cleaned customer records using Excel and corrected duplicate entries.';
const base = {
  ...empty(),
  role: target,
  contact: 'private@example.invalid',
  skills: 'JavaScript',
  education: 'BS in Computing — Hill College',
  jobs: [{ ...position(), title: target, company: 'Private Employer', lines: '• Fixed application bugs.' }],
};
const data = generate(base, target, 'SQL required', 'professional', { 'work-0-0': raw });
const jobLines = [
  'Fixed application bugs.',
  'Cleaned and standardized over 50,000 customer and sales records using Excel.',
  'Removed duplicate entries and corrected inconsistent data. Improved data accuracy from 85% to 98%.',
  'Developed automated reporting templates. Reduced weekly reporting time by 40%.',
];
const profile =
  'Software Engineer with experience in data cleaning and automated reporting. Reduced weekly reporting time by 40%.';
const input = cleanInput({
  whole: true,
  mode: 'Advanced',
  target,
  focus: ['Excel'],
  listedSkills: ['JavaScript'],
  blocks: [
    { id: 'job0', lines: jobLines },
    { id: 'summary', lines: [profile] },
  ],
});
const line = (text: string, ...refs: string[]) => ({ text, refs });
const work = (lines: ReturnType<typeof line>[]) => ({ id: 'job0', reason: 'impact', lines });
const content = (...sections: unknown[]) => JSON.stringify({ sections });
it('uses original work with verbatim answers, never synthesizes applicant experience from the posting', () => {
  const source = originalMaterial(data.d, data, {}, false);
  expect(writingBlocks(source).blocks).toEqual([{ id: 'job0', lines: ['Fixed application bugs.', raw] }]);
  const blocks = writingBlocks(source).blocks;
  const followUps = answerRefs(blocks, data.answers);
  expect(followUps).toEqual([['job0:0', 'job0:1']]);
  expect(answerRefs([{ id: 'job0', lines: ['Replaced action', raw] }], data.answers)).toEqual([]);
  expect(() => cleanInput({ ...input, followUps: [['job0:0', 'summary:0']] })).toThrow();
  const body = generationRequest({ ...input, blocks, followUps }, 'offline');
  expect(body.messages[1].content).not.toMatch(/@|Private Employer|Hill College|SQL|summary:0/);
  expect(body.messages[1].content).toContain(raw);
});
it('respects manual changes, rejected suggestions and deleted entries', () => {
  const user = {
    ...data.d,
    summary: 'My own introduction',
    jobs: [{ ...data.d.jobs[0], lines: 'Updated unit tests.' }],
  };
  expect(originalMaterial(user, data, {}, false)).toMatchObject({ jobs: user.jobs, summary: user.summary });
  expect(originalMaterial({ ...user, jobs: [] }, data, {}, false).jobs).toEqual([]);
  for (const choice of ['Original', 'Edited'])
    expect(originalMaterial(data.d, data, { job0: choice }, false).jobs).toEqual(data.d.jobs);
  expect(originalMaterial(data.d, data, {}, true).jobs).toEqual(data.d.jobs);
});
it('offers evidence and priorities without prefixing candidate copy, and keeps scoped requests distinct', () => {
  const body = generationRequest(input, 'offline');
  const p = JSON.parse(body.messages[1].content);
  expect(p.guidance.targetEvidence).toEqual(['job0:0']);
  expect(p.guidance.priority[0]).toBe('job0:0');
  expect(p.guidance).not.toHaveProperty('edits');
  expect(p.guidance).not.toHaveProperty('profile');
  expect(body).toMatchObject({ temperature: 0.5, max_tokens: 8192, thinking: { type: 'disabled' } });
  const single = cleanInput({ ...input, whole: undefined });
  expect(generationRequest(single, 'offline').temperature).toBe(0.2);
  expect(single.listedSkills).toBeUndefined();
});
it('keeps skills private unless recognized and never treats self-reported skills as proof', () => {
  expect(declaredSkills('JavaScript, Excel, internal name, Adobe private@example.org')).toEqual([
    'JavaScript',
    'Excel',
  ]);
  expect(() => cleanInput({ ...input, listedSkills: ['Adobe private@example.org'] })).toThrow();
  expect(plausibleClaim(jobLines[0], 'Fixed JavaScript application bugs.')).toBe(false);
  const organized = organizeSections(base, 'professional', [], input.blocks);
  expect(organized.skills).toContain('Application debugging');
  expect(organized.skills).toContain('Excel');
  expect(organized.education).toBe('BS in Computing | Hill College');
  expect(organizeSections({ ...base, education: 'shandong' }, 'professional', [], input.blocks).education).toBe(
    'shandong',
  );
});
it('rejects the screenshot-style copy with reordered bullets and a statistic pasted into the profile', () => {
  const reorder = work([
    line(jobLines[1], 'job0:1'),
    line(
      'Removed duplicate entries, corrected inconsistent data, and improved data accuracy from 85% to 98%.',
      'job0:2',
    ),
    line('Developed automated reporting templates and reduced weekly reporting time by 40%.', 'job0:3'),
    line(jobLines[0], 'job0:0'),
  ]);
  expect(
    parseGeneration(
      input,
      content(reorder, {
        id: 'summary',
        reason: 'profile',
        lines: [
          line(profile.split('.')[0] + '.', 'summary:0'),
          line(
            'Reduced weekly reporting time by 40% and improved data accuracy from 85% to 98%.',
            'job0:3',
            'job0:2',
          ),
        ],
      }),
    ),
  ).toEqual([]);
});
it('allows professional wording and multiple bullets from one source, without losing metrics', () => {
  const output = content(
    work([
      line('Resolved application defects.', 'job0:0'),
      line('Cleaned and standardized more than 50,000 customer and sales records in Excel.', 'job0:1'),
      line('Corrected inconsistent data and removed duplicate entries.', 'job0:2'),
      line('Raised data accuracy from 85% to 98%.', 'job0:2'),
      line('Cut weekly reporting time by 40% by developing automated reporting templates.', 'job0:3'),
    ]),
    {
      id: 'summary',
      reason: 'profile',
      lines: [
        line(
          'Experience resolving application defects and automating recurring reporting with templates.',
          'job0:0',
          'job0:3',
        ),
      ],
    },
  );
  expect(parseGeneration(input, output)).toHaveLength(2);
  for (const invalid of [
    output.replace('85%', '70%'),
    output.replace('from 85% ', ''),
    output.replace('more than ', ''),
    output.replace('Cut weekly', 'Increased weekly'),
    output.replace('Excel', 'Tableau'),
    output.replace('time by', 'costs by'),
    output.replace('job0:0', 'job1:0'),
  ])
    expect(parseGeneration(input, invalid)).toEqual([]);
});
it('supports consolidation in a project and retains the boundary between projects and employment', () => {
  const task = cleanInput({
    ...input,
    blocks: [{ id: 'project0', lines: ['Created a prototype in Figma.', 'Tested the prototype with six users.'] }],
  });
  const output = content(
    {
      id: 'project0',
      reason: 'project',
      lines: [line('Built a Figma prototype and tested it with six users.', 'project0:0', 'project0:1')],
    },
    {
      id: 'summary',
      reason: 'profile',
      lines: [line('Project experience testing a prototype with six users.', 'project0:1')],
    },
  );
  expect(parseGeneration(task, output)).toHaveLength(2);
  expect(parseGeneration(task, output.replace('Project experience', 'Professional experience'))).toEqual([]);
});
it('can use a verified title and never infers it from the role target alone', () => {
  const application = cleanInput({
    ...input,
    targetRoles: ['job0'],
    blocks: [{ id: 'job0', lines: [jobLines[0]] }],
  });
  const output = content(work([line('Resolved application defects.', 'job0:0')]), {
    id: 'summary',
    reason: 'profile',
    lines: [line('Software Engineer with a focus on resolving application defects.', 'job0:0')],
  });
  expect(parseGeneration(application, output)).toHaveLength(2);
  expect(parseGeneration({ ...application, targetRoles: undefined }, output)).toEqual([]);
  expect(() => cleanInput({ ...application, targetRoles: ['job9'] })).toThrow();
});
it('handles repeated citations without double counting a number or dropping the entire accomplishment', () => {
  const proof = cleanInput({ ...input, blocks: [{ id: 'job0', lines: [jobLines[0], jobLines[3]] }] });
  const split = [
    line('Resolved application defects.', 'job0:0'),
    line('Automated reporting with templates.', 'job0:1'),
    line('Cut weekly reporting time by 40%.', 'job0:1'),
  ];
  expect(parseGeneration(proof, content(work(split)))).toHaveLength(1);
  expect(parseGeneration(proof, content(work(split.slice(0, 2))))).toEqual([]);
  expect(parseGeneration(proof, content(work([...split, split[2]])))).toEqual([]);
});
it('does not invent other employers', () =>
  expect(plausibleClaim('Worked on support cases.', 'Worked on support cases at Acme.')).toBe(false));
it.each([
  ['Assisted with testing application updates.', 'Led testing for application updates.'],
  ['Our team reduced errors by 25%.', 'Reduced errors by 25%.'],
  ['Planned to launch a new dashboard.', 'Launched a new dashboard.'],
  ['Fixed application bugs.', 'Software Engineer resolving application bugs.'],
  ['Created a prototype.', 'Deployed a prototype to production.'],
  ['Cleaned customer records.', 'Certified expert in customer records.'],
  ['Saved 10 hours.', 'Saved 10 days.'],
  ['Reduced costs by 5%.', 'Reduced costs by 50%.'],
])('prevents unsupported escalation of %s', (before, after) =>
  expect(plausibleClaim(before, after, target)).toBe(false),
);
