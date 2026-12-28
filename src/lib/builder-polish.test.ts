import { expect, it } from 'vitest';
import { outline } from './builder-generation';
import { empty } from './builder-model';
import { noSignals } from './builder-guide';
import { parseGeneration } from './server/builder-generation';
const d = {
  ...empty(),
  name: 'Private Name',
  contact: 'name@example.org',
  education: 'College',
  summary: 'Designer.',
  jobs: [
    { title: 'Designer', company: 'Private Company', dates: '2024', lines: 'name@example.org' },
    { title: 'Manager', company: 'Hidden client', dates: '2026', lines: '• Created reports using SQL.' },
  ],
  projects: 'Demo A\n• Designed forms.\n\nDemo B\n• Created reports.',
};
it('sends only selected entries, protects headers and excludes extra summary output', () => {
  const scope = outline(d, 'Balanced', 'Analyst', noSignals, 'expert', new Set(['job1']));
  expect(scope.input).toEqual({
    omitSummary: true,
    mode: 'Balanced',
    stage: 'expert',
    focus: [],
    target: 'Analyst',
    blocks: [{ id: 'job1', lines: ['Created reports using SQL.'] }],
  });
  const changes = parseGeneration(
    scope.input,
    JSON.stringify({
      sections: [
        { id: 'summary', reason: 'profile', lines: [{ refs: ['job1:0'], text: 'Created reports.' }] },
        { id: 'job1', reason: 'clarity', lines: [{ refs: ['job1:0'], text: 'Built reports using SQL.' }] },
      ],
    }),
  );
  expect(changes).toHaveLength(1);
  expect(scope.merge(d, changes).version).toEqual({
    ...d,
    jobs: [d.jobs[0], { ...d.jobs[1], lines: '• Built reports using SQL.' }],
  });
  expect(() => outline(d, 'Balanced', '', noSignals, undefined, new Set(['job0']))).toThrow(/contact/);
});
it('keeps project headers, order and unselected work intact when applying one project', () => {
  const scope = outline(d, 'Advanced', '', noSignals, undefined, new Set(['project1']));
  expect(scope.input.blocks).toEqual([{ id: 'project1', lines: ['Created reports.'] }]);
  expect(scope.merge(d, [{ id: 'project1', reason: 'clarity', lines: ['Built reports.'] }]).version).toEqual({
    ...d,
    projects: d.projects.replace('Created reports.', 'Built reports.'),
  });
});
