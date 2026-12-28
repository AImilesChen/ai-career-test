// @vitest-environment node
import { expect, it } from 'vitest';
import { sampleText } from '@/components/builder/sample';
import { parseResume, plain, readDraft } from './builder-model';
import { applyEdits, fromProfile, newProfile, noSignals, prompts, propose, supplement } from './builder-guide';
import { analyzeStructure } from './server/resume-quality';

const base = parseResume(sampleText);
const { appliedSkills: applied, listedOnly: listed } = analyzeStructure(plain(base)).quality;
const signals = { ...noSignals, applied, listed };
const qs = prompts(base, signals);

it('improves a real sample when all optional questions are skipped without losing ATS context', () => {
  const original = structuredClone(base);
  const edits = propose(base, supplement(base, qs, {}), signals);
  const output = applyEdits(base, edits);
  expect(base).toEqual(original);
  expect(output.summary).toContain('Builds Power BI dashboards');
  expect(output.summary).not.toContain('Python');
  expect(output.jobs[0].lines).toMatch(/^• Used SQL to cut reporting time by 25%/);
  expect(output.jobs[0].lines).toContain('Prepared forecasts for seasonal demand using Excel.');
  expect(analyzeStructure(plain(output)).score).toBeGreaterThanOrEqual(analyzeStructure(plain(base)).score);
  expect(
    applyEdits(
      base,
      edits,
      edits.map((e) => e.key),
    ),
  ).toEqual(base);
});
it('never writes an unanswered question into the draft and permits independent rejection', () => {
  expect(qs.map((q) => q.key)).toEqual(['topic', 'impact', 'project']);
  expect(supplement(base, qs, { project: 'No.', topic: 'N/A' })).toEqual(base);
  const filled = supplement(base, qs, {
    topic: 'seasonal demand',
    impact: 'Replaced manual calculations',
    project: 'Cleaned data with Python',
  });
  const edits = propose(base, filled, signals);
  expect(plain(applyEdits(base, edits))).toContain('Cleaned data with Python.');
  const d = applyEdits(base, edits, ['projects']);
  expect(plain(d)).not.toContain('Cleaned data');
  expect(d.jobs[0].lines).toContain('findings on seasonal demand to regional managers.');
  expect(d.jobs[0].lines).toContain('Replaced manual calculations.');
  expect(applyEdits(base, edits, ['job0']).jobs).toEqual(base.jobs);
});
it('reorders only existing skills and complete bullets in the same role', () => {
  const d = parseResume(sampleText);
  d.jobs.push({
    title: 'Assistant',
    company: 'Another',
    dates: '2020',
    lines: '• Built dashboards\ncontinued on the next line\n• Reduced errors by 50%',
  });
  const out = applyEdits(d, propose(d, d, { ...signals, priority: ['Power BI', 'Tableau'] }));
  expect(out.skills.startsWith('Data & reporting: Power BI, SQL')).toBe(true);
  expect(out.jobs[0].lines.startsWith('• Developed dashboards in Power BI')).toBe(true);
  expect(out.jobs[1]).toEqual(d.jobs[1]);
  expect(plain(out)).not.toContain('Tableau');
});
it('uses only supplied project facts when a student has no employer', () => {
  const d = fromProfile(
    {
      ...newProfile('Designer'),
      name: 'Rae',
      project: true,
      title: 'Poster',
      company: 'Old form',
      task: 'I designed a poster',
      tool: 'Figma',
    },
    'modern',
  );
  const out = applyEdits(d, propose(d, d, noSignals, true));
  expect(out.projects).toContain('Designed a poster using Figma.');
  expect(out.summary).toContain('project experience');
  expect(plain(out)).not.toMatch(/WORK EXPERIENCE|Old form|Maya|%/);
  expect(out.theme).toBe('modern');
});
it('supports multiple tasks and attaches the result and tool to the first task only', () => {
  const d = fromProfile(
    {
      ...newProfile('Analyst'),
      name: 'Tess',
      title: 'Assistant',
      task: '• I built reports\n- I shared updates',
      tool: 'R',
      result: 'Saved 3 hours',
      skills: 'r, Excel',
    },
    'classic',
  );
  expect(d.jobs[0].lines).toBe('• Built reports using R. Saved 3 hours.\n• Shared updates.');
  expect(d.skills).toBe('r, Excel');
  expect(() => fromProfile(newProfile(), 'classic')).toThrow();
  expect(() => readDraft({ ...d, skills: 'x'.repeat(24000) })).toThrow();
});
it('provides limited prompts even for a short CV and leaves unrecognised wording intact', () => {
  const d = parseResume('Alice\nEditor\nEducation\nCollege\nSkills\nWriting');
  expect(prompts(d, noSignals)).toHaveLength(3);
  expect(applyEdits(d, propose(d, d, noSignals))).toEqual(d);
});
