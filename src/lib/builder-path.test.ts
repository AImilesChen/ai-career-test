// @vitest-environment node
import { it, expect, vi } from 'vitest';
import {
  assemble,
  choose,
  initialSelection,
  versionEdits,
  chosenVersion,
  evidenceDraft,
  projectBlocks,
} from './builder-path';
import { noSignals, newProfile } from './builder-guide';
import { cleanInput, outline } from './builder-generation';
import { parseGeneration, generateSections } from './server/builder-generation';
import { plain } from './builder-model';
const p = {
  ...newProfile('Analyst'),
  name: 'Avery',
  title: 'Analyst',
  company: 'Alpine',
  contact: 'private@example.com',
  task: 'I built reports using SQL\nReduced reporting time by 20%',
};
const base = assemble(
  [
    p,
    { ...newProfile(), title: 'Analyst', company: 'Alpine', task: 'I created dashboards using Excel' },
    {
      ...newProfile(),
      project: true,
      title: 'Dashboard demo',
      task: 'Built a dashboard',
      result: 'Three users tested the dashboard',
    },
    { ...newProfile(), project: true, title: 'Second demo', task: 'Analyzed sales data' },
  ],
  'classic',
  'application',
);
it('keeps multiple projects and repeated job titles separate and preserves the master', () => {
  const saved = structuredClone(base);
  expect(projectBlocks(base.projects)).toHaveLength(2);
  const selected = choose(base, { omit: ['role-0', 'project-1'], order: {} });
  const enriched = evidenceDraft(
    selected,
    {},
    { skill: { text: 'Analyzed logs using Python', destination: '0' } },
    noSignals,
  );
  const edits = versionEdits(base, selected, enriched, noSignals, false, false, 'Balanced');
  const out = chosenVersion(base, edits, [], 'A copy');
  expect(out.jobs).toHaveLength(1);
  expect(plain(out)).not.toMatch(/SQL|Second demo|20%/);
  expect(out.jobs[0].lines).toContain('Python');
  expect(out.projects).toContain('Three users');
  expect(
    chosenVersion(
      base,
      edits,
      edits.map((e) => e.key),
      '',
    ),
  ).toEqual(base);
  expect(base).toEqual(saved);
});
it('respects a manual order and an excluded bullet', () => {
  const v = choose(base, { ...initialSelection(), omit: ['1-0'], order: { 0: [1, 0] } });
  const d = chosenVersion(base, versionEdits(base, v, v, { ...noSignals, priority: ['SQL'] }, false, true), [], '');
  expect(d.jobs[0].lines.split('\n')[0]).toContain('20%');
  expect(d.jobs[1].lines).toBe('');
});
const only = { ...base, jobs: [base.jobs[0]], projects: '' };
const { input, merge } = outline(only, 'Advanced', 'Reporting analyst', { ...noSignals, priority: ['SQL', 'Tableau'] });
const response = {
  sections: [
    {
      id: 'job0',
      reason: 'impact',
      lines: [
        { text: 'Cut reporting time by 20%.', refs: ['job0:1'] },
        { text: 'Developed reports using SQL.', refs: ['job0:0'] },
      ],
    },
    { id: 'summary', reason: 'profile', lines: [{ text: 'Experience building reports using SQL.', refs: ['job0:0'] }] },
  ],
};
it('generates multi-section revisions through an injected HTTP stub, without sending identity or role headers', async () => {
  const fetcher = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(response) } }] }));
  const result = await generateSections(input, { DEEPSEEK_API_KEY: 'test-only' }, fetcher);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(JSON.stringify(fetcher.mock.calls)).not.toMatch(/Avery|private@|Alpine/);
  expect(result).toHaveLength(2);
  const d = merge(only, result).version;
  expect(d.summary).toContain('SQL');
  expect(d.jobs[0].lines.startsWith('• Cut reporting')).toBe(true);
  expect(d.contact).toBe(only.contact);
  expect(d.education).toBe(only.education);
  expect(plain(d)).not.toMatch(/Tableau/);
});
it('rejects leaks, changed metrics, unsupported tools, mismatched or incomplete references and cross-role reassignment', () => {
  for (const target of ['me@example.org', 'https://example.org', '+44 778 901 2345'])
    expect(() => cleanInput({ ...input, target })).toThrow();
  const content = JSON.stringify(response);
  for (const bad of [
    content.replace('20%', '80%'),
    content.replace('SQL', 'Tableau'),
    content.replace('job0:1', 'job1:1'),
    content.replace('job0:1', 'job0:0'),
    content.replace('Cut', 'Never cut'),
    JSON.stringify({ sections: [response.sections[1]] }),
  ])
    expect(parseGeneration(input, bad)).toEqual([]);
  expect(parseGeneration({ ...input, mode: 'Conservative' }, content)).toEqual([]);
});
it('keeps drafts usable after a provider error or sandbox restriction', async () => {
  const stub = vi.fn(async () => new Response('', { status: 503 }));
  expect(await generateSections(input, { DEEPSEEK_API_KEY: 'test-only' }, stub)).toEqual([]);
  expect(
    await generateSections(input, { DEEPSEEK_API_KEY: 'test-only', CAREER_PRO_SANDBOX: '1' } as never, stub),
  ).toEqual([]);
  expect(stub).toHaveBeenCalledOnce();
});

it('preserves the project header, evidence order, origin and independent role boundaries', () => {
  const project = {
    ...base,
    summary: '',
    jobs: [{ ...base.jobs[0], lines: '' }],
    projects: 'Course project | Research\n2025\n• Built a prototype.\n• Tested a prototype with six students.',
  };
  const plan = outline(project, 'Advanced', 'Designer', noSignals);
  expect(plan.input.blocks[0].lines).toHaveLength(2);
  const changes = parseGeneration(
    plan.input,
    JSON.stringify({
      sections: [
        {
          id: 'project0',
          reason: 'project',
          lines: [{ text: 'Developed a prototype and tested with six students.', refs: ['project0:0', 'project0:1'] }],
        },
      ],
    }),
  );
  const copy = plan.merge(project, changes);
  expect(copy.sources.projects).toHaveLength(2);
  expect(copy.version.projects).toMatch(/^Course project \| Research\n2025\n• Developed/);
  expect(project.projects).toContain('Built a prototype');
});
