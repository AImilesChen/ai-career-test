// @vitest-environment node
import { it, expect } from 'vitest';
import { sampleText } from '@/components/builder/sample';
import { parseResume, plain, empty, type Draft } from './builder-model';
import { noSignals } from './builder-guide';
import { addNotes, localReview, findings, themes, type Notes } from './builder-coach';
import { choose, versionEdits, chosenVersion } from './builder-path';

const source = parseResume(sampleText);
function run(base: Draft, notes: Notes = {}, priority: string[] = [], manual = false) {
  const s = { ...noSignals, priority };
  const f = findings(base, s);
  const filled = addNotes(base, f, notes, 'Balanced');
  const initial = chosenVersion(base, versionEdits(base, base, filled, s, false, manual), [], 'Copy');
  return localReview(base, filled, initial, s, f, notes, 'Balanced', manual, '');
}
it('infers evidence from actual lines, not job requirements', () => {
  const copy = structuredClone(source);
  const f = findings(source, noSignals);
  expect(themes(f)).toEqual(
    expect.arrayContaining([
      'Measured impact',
      'Reporting & visualization',
      'Communicating findings',
      'Forecasting & modeling',
    ]),
  );
  const checked = run(source, {}, ['Tableau', 'Excel']);
  expect(checked.version.jobs[0].lines.split('\n')[0]).toContain('Excel');
  expect(checked.version.summary).toContain('25%');
  expect(checked.version.summary).not.toContain('Python');
  expect(plain(checked.version)).not.toMatch(/Tableau|18 stores|% increase/);
  expect(source).toEqual(copy);
  expect(checked.summaries.length).toBeGreaterThan(1);
});
it('attaches method and scope to one entry only, without overriding authorship', () => {
  const out = run(source, {
    'work-0-0': 'Across 11 branches',
    'work-0-0-outcome': 'Supervisors reviewed orders each morning',
    'work-0-3': 'I flagged a delay. Managers selected a new supplier.',
  });
  expect(out.enriched).toContain('11 branches');
  const rows = out.choices.job0;
  expect(rows.filter((x) => x.after.includes('11 branches'))).toHaveLength(1);
  expect(rows.find((x) => x.before.includes('dashboards'))!.after).toContain('Supervisors reviewed orders');
  expect(rows.find((x) => x.before.includes('Shared'))!.after).toContain('Managers selected a new supplier.');
  expect(out.summaries.slice(1).join()).not.toContain('11 branches');
});
it('ignores unknown answers and never turns planned or negative claims into strengths', () => {
  expect(run(source, { 'work-0-1': 'Not sure.', 'example-task': 'n/a' }).version).toEqual(run(source).version);
  const d = {
    ...empty(),
    jobs: [
      {
        title: 'Assistant',
        company: 'Org',
        dates: '',
        lines: '• Planned to cut costs by 10%.\n• Never ran campaigns.',
      },
    ],
  };
  expect(themes(findings(d, noSignals))).toEqual([]);
  expect(run(d).version.summary).toBe('');
  expect(run(d).version.jobs[0].lines).toEqual(d.jobs[0].lines);
});
it('keeps separate role IDs and the manually selected order for a second occupation', () => {
  const d = {
    ...empty(),
    jobs: ['North', 'West'].map((company) => ({
      title: 'Coordinator',
      company,
      dates: '',
      lines: '• Responsible for training staff.\n• Saved 50 hours.',
    })),
  };
  const out = run(d, { 'work-1-0': 'I trained new hires on safety procedures.' }, [], true).version;
  expect(out.jobs[0].lines).toMatch(/^• Trained staff/);
  expect(out.jobs[0].lines).not.toContain('safety');
  expect(out.jobs[1].lines).toContain('Trained new hires');
  expect(plain(run(choose(d, { omit: ['role-0', '1-1'], order: {} })).version)).not.toMatch(/North|50 hours/);
});
it('keeps projects separate from jobs and preserves existing project headers', () => {
  const d = { ...source, projects: 'Research | University\n2023\n• I conducted a review of product data.' };
  expect(() => run(d, { 'example-task': 'A new test' })).toThrow(/Name/);
  const out = run(d, {
    'projects-0-2': 'I checked for duplicates',
    'example-name': 'Second study',
    'example-task': 'I tested filters',
    'example-result': 'Three volunteers completed the task',
  }).version;
  expect(out.projects).toContain('2023\n• Reviewed product data. Checked for duplicates.');
  expect(out.projects).toContain('\n\nSecond study\n• Tested filters.\n• Three volunteers');
  expect(out.jobs[0].lines).not.toContain('volunteers');
});
it('keeps qualifications and links as facts, without manufacturing dates or contact details', () => {
  const out = run(
    { ...source, education: 'BA in Economics | In progress' },
    { certifications: 'ABC | Pending', contact: 'https://example.org/cv', other: '• I organized a workshop' },
  ).version;
  expect(out.education).toBe('Bachelor of Arts in Economics | In progress');
  expect(out.certifications).toBe('ABC | Pending');
  expect(out.contact).toContain('https://example.org/cv');
  expect(out.other).toBe('• Organized a workshop.');
  expect(out.summary).not.toContain('economics');
});
it('accepts a project-only background without assigning a job title', () => {
  const out = run({
    ...empty(),
    projects: 'Studio\n• Designed an accessible sign.\n• Tested the sign with visitors.',
  }).version;
  expect(out.summary).toContain('Project experience');
  expect(plain(out)).not.toMatch(/EMPLOYMENT|WORK EXPERIENCE|Alder/);
});

it('uses different evidence for different roles and never copies a missing skill', () => {
  const a = run(source, {}, ['Power BI', 'Tableau']).version;
  const b = run(source, {}, ['Excel']).version;
  expect(a.summary).toContain('regional managers');
  expect(b.summary).toContain('statistics');
  expect(b.summary).not.toContain('regional managers');
  expect(a.jobs[0].lines.split('\n').sort()).not.toEqual(b.jobs[0].lines.split('\n').sort());
  expect(plain(a)).not.toContain('Tableau');
});
it('does not add new numbers after parsing input from a different student', () => {
  const d = { ...empty(), projects: 'Library | Assignment\n• I tested a catalog with 9 students.' };
  const out = run(d, {
    'projects-0-1': 'I revised the search form.',
    'projects-0-1-outcome': '7 of 9 completed the follow-up.',
  });
  expect(out.version.projects).toContain('Revised the search form.');
  expect(out.version.projects.match(/\d+/g)).toEqual(['9', '7', '9']);
  expect(out.version.jobs[0].lines).toBe('');
});
