import { describe, it, expect } from 'vitest';
import { buildDiagnostic as analyze, mapEvidence } from './resume-pipeline';
import { revisionDelta, sameResume } from './resume-comparison';

const head = 'Dana Lee\nuser@example.org\nWork Experience\nData Analyst | Shop\n2023 – Present\n';
const line = '- Reduced reporting time by 25% using SQL.';
const basic = head + line;
const job = 'Minimum qualifications\n- Proficiency in Python for data cleaning.';
function python(text: string, target = job) {
  const { requirements, evidence } = mapEvidence('Experience\n' + text + '\nSkills\nPython, SQL', target);
  return evidence[requirements.findIndex((r) => r.term === 'python')];
}
describe('ATS v4 controlled changes', () => {
  it('scores only grounded checks and never rewards repetition or extra headings', () => {
    const d = analyze(basic);
    const repeated = analyze(basic + '\n' + line + '\n• REDUCED reporting time by 25% using SQL!');
    expect(repeated.score).toBeLessThan(d.score);
    expect(repeated.metrics.quantifiedStatements).toBe(1);
    expect(repeated.quality.duplicates).toBe(2);
    expect(analyze(basic + '\nEducation\nSummary\nSkills').score).toBe(d.score);
    expect(analyze('Experience\nEducation\nSkills\n• Python').quality.examples).toBe(0);
    expect(analyze('').score).toBe(0);
    expect(d.checks.reduce((n, c) => n + c.points, 0)).toBe(d.score);
    expect(JSON.stringify(d)).not.toMatch(/user@|reporting time/);
  });
  it('accepts phone or email but never counts dates as phone numbers', () => {
    const phone = basic.replace('user@example.org', '(415) 555-0123');
    expect(analyze(phone).score).toBe(analyze(basic).score);
    expect(analyze(basic.replace('user@example.org', '2019-2024')).contactDetected.phone).toBe(false);
  });
  it.each([
    'Worked toward a goal of reducing costs by 25%.',
    'Projected savings of $500.',
    'My team cut costs by 20%.',
    'Did not increase revenue by 10%.',
    'Used SQL to review 15% of orders.',
  ])('does not turn %s into impact', (s) => {
    expect(analyze(head + '- ' + s).metrics.quantifiedStatements).toBe(0);
  });
  it('recognizes richer non-numeric examples and clear communication verbs', () => {
    const simple = analyze(head + '- Shared weekly findings with regional managers.');
    const detailed = analyze(
      head + '- Briefed regional managers on weekly findings to support their review of sales trends.',
    );
    expect(detailed.score).toBeGreaterThan(simple.score);
    expect(detailed.metrics.quantifiedStatements).toBe(0);
  });
  it('counts real work without forcing figures and separates listed tools from examples', () => {
    const d = analyze(
      head +
        '- Cleaned inventory data with Python.\n- Built a dashboard for weekly reviews.\nSkills\nPython, SQL',
    );
    expect(d.quality.appliedSkills).toContain('python');
    expect(d.quality.listedOnly).toContain('sql');
    expect(d.quality.examples).toBe(2);
    expect(d.quality.purpose).toBeGreaterThan(0);
    expect(d.metrics.quantifiedStatements).toBe(0);
    expect(
      analyze('Projects\n- Created an ordering system for a cafe.').issues.map((x) => x.code),
    ).not.toContain('missing_experience_heading');
  });
  it.each([
    'Cleaned weekly sales data with Python.',
    'Used Python to clean sales data.',
    'Created Excel forecasts. Cleaned weekly sales data with Python.',
  ])('understands %s', (s) => {
    expect(python(s)).toMatchObject({ state: 'supported', spanIds: ['span-2'] });
  });
  it.each([
    'Used Python to build a website.',
    'Led Python workshops for students.',
    'Learning Python for data cleaning.',
    'Created Excel forecasts. Python for data cleaning.',
    'Did not use Python to clean data.',
    'Used Python for reporting. Cleaned data using Excel.',
    'Used Python for reporting and cleaned data with Excel.',
  ])('does not verify unrelated tasks: %s', (s) => {
    expect(python(s).state).not.toBe('supported');
  });
  it('retains the distinction between the tool and a specific task', () => {
    expect(python('Used Python to build a website.', 'Required: Python').state).toBe('supported');
    expect(python('Used Python to build a website.').rationale).toMatch(/cleaning/i);
  });
  it('detects meaningful differences without persisting original text', () => {
    expect(sameResume(basic, basic.replace(/\n/g, '\r\n\n').replace('Reduced', '   Reduced'))).toBe(true);
    expect(sameResume(basic, basic.replace('25%', '2.5%'))).toBe(false);
    const changed = revisionDelta(basic, basic.replace('Reduced', 'Cut'));
    expect(changed).toMatchObject({ added: 1, removed: 1, newLines: [6], oldLines: [6] });
    expect(JSON.stringify(changed)).not.toContain('reporting');
    expect(revisionDelta('A\nB\nC', 'B\nA\nC')).toMatchObject({ reordered: true, added: 0, removed: 0 });
  });
});
