import { expect, it } from 'vitest';
import { buildReview } from './resume-feedback';
const resume =
  'Maya\nuser@example.com\nExperience\n• Built Power BI dashboards for weekly inventory reviews.\n• Reduced reporting time by 25% using SQL.\n• Created Excel forecasts for seasonal demand.\n• Shared weekly findings with regional managers.\nSkills\nExcel, SQL, Python';
it('shows a usable revision, a specific question and a supported strength without inventing facts', () => {
  const { notes } = buildReview(resume);
  expect(notes.map((x) => x.kind)).toEqual(['edit', 'clarify', 'keep', 'clarify', 'keep']);
  expect(notes[0].rewrite).toBe('Forecasted seasonal demand in Excel.');
  expect(notes[1].question).toContain('Python');
  expect(notes[3].question).toContain('regional managers');
  expect(notes[1].question).not.toContain('inventory');
  expect(notes[1].rewrite).toBeUndefined();
  expect(notes[2].reason).toContain('25%');
  expect(notes[2].reason).toContain('SQL');
  expect(notes[4].rewrite).toBeUndefined();
  for (const n of notes) {
    expect(n.quote).not.toContain('@');
    if (n.rewrite) expect(n.rewrite).not.toMatch(/\[|%|\d/);
  }
});
it.each([
  ['Used Tableau to track weekly orders.', 'Tracked weekly orders using Tableau.'],
  ['I coordinated the evening shift.', 'Coordinated the evening shift.'],
  ['Created a checklist in order to reduce handoff errors.', 'Created a checklist to reduce handoff errors.'],
  ['Used Python to process 1,500 records.', undefined],
  ['Helped with the deployment of billing services.', undefined],
  ['Goal: reduced costs by 15%.', undefined],
  ['Answered customer complaints about payments.', undefined],
])('keeps transformations bounded: %s', (line, edit) => {
  const [note] = buildReview('Projects\n1. ' + line).notes;
  expect(note.rewrite).toBe(edit);
  if (!edit) expect(note.question).toBeTruthy();
});
it.each([
  'I did not create the dashboard.',
  'I worked with a team that used SQL.',
  'Developed demo site https://example.com',
  'Built a report for user@sample.com',
  'Call (415) 555-0123',
  'Planned to reduce costs by 20%.',
  'Projected revenue increased by 50%.',
])('never turns a sensitive or unconfirmed statement into a personal accomplishment: %s', (s) => {
  const notes = buildReview('Work Experience\n- ' + s).notes;
  expect(notes.every((n) => !n.rewrite && n.kind !== 'keep')).toBe(true);
  if (/@|http|415/.test(s)) expect(notes).toHaveLength(0);
});
it('keeps duplicate guidance separate from improvements', () => {
  const notes = buildReview('Experience\n- Built dashboards in Excel.\n- BUILT DASHBOARDS IN EXCEL!').notes;
  expect(notes).toHaveLength(1);
  expect(notes[0]).toMatchObject({ kind: 'duplicate', span: 3 });
});
it('returns only bounded literal evidence and drops header, contact and unrelated spans', () => {
  const data = buildReview(
    resume,
    'Python for data cleaning.\nSend SQL to user@sample.com\nNeed JavaScript.',
    [
      { id: 'p', term: 'python', spans: ['span-9'] },
      { id: 's', term: 'sql', spans: ['span-2'] },
      { id: 'j', term: 'java', spans: ['span-1'] },
    ],
  );
  expect(data.evidence).toEqual([
    { id: 'p', need: 'Python for data cleaning.', quote: 'Excel, SQL, Python' },
  ]);
  expect(JSON.stringify(data)).not.toContain('user@');
});
