// @vitest-environment node
import { it, expect } from 'vitest';
import { matchJobEvidence } from './server/ats-evidence';
import catalog from './occupation-index.json';
import { empty, readDraft, plain, position, type Draft } from './builder-model';
import { noSignals } from './builder-guide';
import { findings, localReview, addNotes, followUp } from './builder-coach';
import { strategy, occupationFor, guidedPrompt, type Stage } from './builder-strategy';
import { professionalLine, preservesFacts, reviewChecks } from './builder-writing';
import { cleanInput, outline } from './builder-generation';
import { generationRequest, parseGeneration } from './server/builder-generation';
function draft(title: string, lines: string): Draft {
  return { ...empty(), role: title, jobs: [{ ...position(), title, lines }] };
}
function run(base: Draft, stage?: Stage, notes: Record<string, string> = {}, posting = '') {
  const p = strategy(base, base.role, posting, noSignals, catalog, stage);
  const s = { ...noSignals, priority: p.priorities };
  const e = findings(base, s, p);
  const filled = addNotes(base, e, notes, 'Balanced');
  return localReview(base, filled, filled, s, e, notes, 'Balanced', false, base.role, p);
}
it('only selects catalog titles or confirmed choices and does not insert job requirements', () => {
  expect(catalog).toHaveLength(878);
  expect(occupationFor(catalog, 'Senior Software Engineer')?.code).toBe('15-1252.00');
  expect(occupationFor(catalog, 'Registered Nurse')?.code).toBe('29-1141.00');
  expect(occupationFor(catalog, 'New role XYZ')).toBeUndefined();
  const d = draft('Accountant', '• I reviewed invoices for suppliers.\n• I reconciled the ledger.');
  expect(strategy(d, 'Accountant', '', noSignals, catalog, 'expert', '').occupation).toBeUndefined();
  expect(strategy(d, 'Accountant', '', noSignals, catalog, 'expert', '11-1021.00').occupation?.code).toBe('11-1021.00');
  const original = structuredClone(d);
  const out = run(d, 'transition', {}, 'SAP required. Manage direct reports.');
  expect(plain(out.version)).not.toMatch(/SAP|direct reports|financial records of individuals/i);
  expect(d).toEqual(original);
});
it.each([
  ['Marketing Specialist', 'Launched campaigns for new subscribers.', 'Audience development'],
  ['Registered Nurse', 'I coordinated discharge plans for patients.', 'Care coordination'],
  ['UX Designer', 'I built a prototype of the settings menu.', 'Design decisions'],
  ['Operations Manager', 'I coordinated warehouse handoffs for delayed orders.', 'Operational planning'],
  ['Accountant', 'I reconciled invoices.', 'Financial accuracy'],
  ['Sales Director', 'I negotiated contracts with clients.', 'Client relationships'],
  ['Support Specialist', 'Resolved customer complaints.', 'Customer service'],
  ['Teacher', 'I prepared lessons on geometry.', 'Teaching & learning'],
  ['Senior Software Engineer', 'I developed REST APIs.', 'Software delivery'],
  ['Operations Manager', 'I trained new hires.', 'People development'],
])('uses the line of evidence for %s · %s', (role, text, label) => {
  const d = draft(role, '• ' + text);
  const p = strategy(d, role, '', noSignals, catalog);
  const entry = findings(d, noSignals, p)[0];
  expect(entry.label).toBe(label);
  expect(followUp(entry)).not.toBe(entry.question);
  expect(guidedPrompt(p, text, false, false).label).toBe(label);
});
it('does not describe a warehouse handoff as clinical work, including alternative profiles', () => {
  const d = draft(
    'Dispatch Supervisor',
    '• I coordinated handoffs for delayed orders.\n• I scheduled shifts for 12 agents.',
  );
  d.role = 'Operations Manager';
  const r = run(d, 'transition');
  expect(r.summaries.join(' ')).not.toMatch(/patient|clinical|care coordination|Operations Manager/i);
  expect(r.version.summary).toContain('12 agents');
  expect(r.version.jobs[0].title).toBe('Dispatch Supervisor');
});
it('retains recent seniority, action, method, paired result and attribution', () => {
  const d = draft(
    'Senior Developer',
    '• I wrote integration tests for payment processing.\n• I implemented a local cache. This reduced response time from 320 ms to 110 ms.',
  );
  d.jobs.push({ ...position(), title: 'Junior Developer', lines: '• I developed a program for a different client.' });
  const out = run(d, 'expert', { 'work-0-0': 'I ran these checks on every release.' });
  expect(out.version.summary).toContain('Senior Developer');
  expect(out.version.summary).toContain('from 320 ms to 110 ms');
  expect(out.version.summary).not.toContain('different client');
  expect(out.version.jobs[0].lines).toContain('local cache, reducing response time from 320 ms to 110 ms');
  expect(out.version.jobs[1].lines).not.toContain('release');
  expect(out.choices.job0.some((v) => v.evidence.length === 2)).toBe(true);
});
it('uses project evidence and preserves older formats and all sections', () => {
  const d = draft('Intern', '• I updated product labels.');
  d.projects = 'Forms project\n• I designed a prototype.\n• I interviewed first-time users.';
  d.education = 'BA in Design | Example University';
  const out = run(d).version;
  expect(out.emphasis).toBe('projects');
  expect(plain(out).indexOf('PROJECTS')).toBeLessThan(plain(out).indexOf('WORK EXPERIENCE'));
  expect(out.summary).toMatch(/project/i);
  expect(out.projects).toContain('Forms project');
  expect(readDraft({ ...out, emphasis: undefined }).emphasis).toBe('experience');
  expect(() => readDraft({ ...out, emphasis: 'invalid' })).toThrow();
});
it.each([
  ['Estimated savings of $450', 'Savings of $450'],
  ['Assisted with training', 'Led training'],
  ['Reduced time by 30%', 'Increased time by 30%'],
  ['Raised prices from 2 to 3', 'Raised prices from 3 to 2'],
  ['Wrote SQL queries', 'Wrote Python queries'],
  ['Reduced delays by 40 minutes', 'Reduced delays by 40 hours'],
  ['Filed reports', 'Filed [number] reports'],
  ['Team delivered 4 releases', 'Delivered 4 releases'],
])('keeps scope and metrics for %s', (before, after) => {
  expect(preservesFacts(before, after)).toBe(false);
  expect(professionalLine(before, after).text).toBe(before);
});
it('does not manufacture a result or qualification when information is sparse', () => {
  const d = draft('Assistant', '• Planned a pilot.');
  const out = run(d, 'professional');
  expect(plain(out.version)).not.toMatch(/launched|achieved|[0-9]%/i);
  expect(reviewChecks(out.version, d).join(' ')).toMatch(/contact email/);
  expect(reviewChecks({ ...out.version, summary: 'Saved 94 hours.' }, d).join(' ')).toMatch(/figures/);
});
it('prepares the stage and validates output offline with no request or contact details', () => {
  const d = draft('Engineering Manager', '• Built internal tools for 8 engineers.');
  d.contact = 'private@example.org';
  d.name = 'Private Name';
  const { input } = outline(d, 'Advanced', 'Manager', noSignals, 'lead');
  const request = generationRequest(input, 'offline');
  expect(JSON.stringify(request)).not.toMatch(/private@example.org|Private Name/i);
  expect(request.messages[0].content).toContain('team contributions');
  expect(() => cleanInput({ ...input, stage: 'other' })).toThrow();
  expect(
    parseGeneration(
      input,
      JSON.stringify({
        sections: [
          {
            id: 'job0',
            reason: 'impact',
            lines: [{ text: 'Built internal tools for 80 engineers.', refs: ['job0:0'] }],
          },
        ],
      }),
    ),
  ).toEqual([]);
});
it('distinguishes managing a schedule from plans to learn a tool', () => {
  const job =
    'Operations Manager\nRequired qualifications\n- Experience scheduling shifts and tracking shipments.\n- Strong Excel skills.\nPreferred qualifications\n- SAP experience.';
  const status = (body: string) => {
    const { requirements, evidence } = matchJobEvidence(body, job);
    return Object.fromEntries(requirements.map((r, i) => [r.term, evidence[i].state]));
  };
  const supported = status(
    'PROJECTS\n• Tracked shipments in Excel for the dispatch team.\nWORK EXPERIENCE\n• Scheduled shifts for 14 customer support agents.',
  );
  expect(supported).toMatchObject({ excel: 'supported', scheduling: 'supported', shipments: 'supported' });
  const planned = status('WORK EXPERIENCE\n• Scheduled to start using Excel next month.\n• Never tracked shipments.');
  expect(planned.excel).not.toBe('supported');
  expect(planned.scheduling).not.toBe('supported');
  expect(planned.shipments).not.toBe('supported');
});
