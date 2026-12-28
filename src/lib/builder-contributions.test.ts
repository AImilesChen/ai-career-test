// @vitest-environment node
import { expect, it } from 'vitest';
import { empty, plain } from './builder-model';
import { preservesFacts } from './builder-writing';
import { generate } from './builder-studio';
import { renderResume } from './builder-pdf';
import { extractResumePdf } from './server/ats-document';
import { matchJobEvidence } from './server/ats-evidence';
import { skillLabel } from './skill-label';

const role = 'Data Analyst';
const job = { title: role, company: 'Example', dates: 'Jun 2023 – Present', lines: '• Cleaned datasets' };
const base = { ...empty(), role, name: 'Test', skills: 'Excel', jobs: [job] };
const answer =
  'I cleaned and standardized over 50,000 customer and sales records using Excel, removed duplicate entries, corrected inconsistent data and developed automated reporting templates. My work improved data accuracy from 85% to 98% and reduced weekly reporting time by 40%.';
const jd =
  'We are looking for a Data Analyst to support business decisions through data analysis and reporting.\n\nResponsibilities:\n- Collect, clean and validate sales and customer data.\n- Analyze business trends and identify opportunities for improvement.\n- Create weekly and monthly performance reports using Excel.\n- Develop dashboards using Power BI.\n- Use SQL to extract and analyze business data.\n- Present actionable insights to management.\n\nRequirements:\n- 2+ years of experience in data analysis.\n- Advanced Excel skills, including Pivot Tables and VLOOKUP.\n- Proficiency in SQL and Power BI.\n- Strong analytical and problem-solving skills.\n- Excellent communication skills.';

it('carries only supported requirements and the full contribution into the actual PDF', async () => {
  const result = generate(base, role, jd, 'professional', { 'work-0-0': answer });
  const { d, review } = result;
  const work = d.jobs[0].lines;
  expect(work).not.toMatch(/Cleaned datasets|My work/i);
  expect(work.split('\n').length).toBeGreaterThanOrEqual(3);
  expect(preservesFacts(job.lines + ' ' + answer, work)).toBe(true);
  expect(work).toContain('over 50,000 customer and sales records using Excel');
  expect(work).toMatch(/removed duplicate entries and corrected inconsistent data/i);
  expect(work).toContain('Developed automated reporting templates');
  expect(review.choices.job0.map((c) => c.after).join('\n')).toBe(work);
  expect(review.choices.job0[0].before).toBe(job.lines);
  expect(review.enriched).toBe(d.summary);
  const general = generate(base, role, '', 'professional', { 'work-0-0': answer });
  expect(d.summary).not.toBe(general.d.summary);
  expect(general.d.jobs[0].lines).toBe(work);
  expect(d.summary).toMatch(/Excel/);
  expect(d.summary).toMatch(/85% to 98%|40%/);
  expect(plain(d)).not.toMatch(/SQL|Power BI|Pivot|VLOOKUP/i);
  const { pdf, pages } = await renderResume({ ...d, layout: 'application' }, async () => {
    throw Error('font');
  });
  const { text } = await extractResumePdf(pdf, 24000, 'builder');
  expect(pages).toHaveLength(1);
  expect(text.replace(/\s+/g, ' ')).toContain(work.replace(/\s+/g, ' '));
  expect(text).not.toMatch(/SQL|Power BI|Pivot|VLOOKUP/i);
});

it.each(['PivotTables', 'Pivot Table', 'pivot tables', 'Pivot-Table'])(
  'treats %s as one requirement and keeps lookup separate',
  (tool) => {
    const { requirements, evidence } = matchJobEvidence(
      'Experience\n• Created PivotTables in Excel to analyze sales.',
      'Required skills:\n- Excel, ' + tool + ' and VLOOKUP.',
    );
    expect(requirements.map((r) => r.term).sort()).toEqual(['excel', 'pivot tables', 'vlookup']);
    expect(requirements.map((r) => skillLabel(r.term)).sort()).toEqual(['Excel', 'Pivot Tables', 'VLOOKUP']);
    expect(evidence[requirements.findIndex((r) => r.term === 'pivot tables')].state).toBe('supported');
    expect(evidence[requirements.findIndex((r) => r.term === 'vlookup')].state).toBe('missing_evidence');
  },
);

it('keeps project and marketing evidence separate and preserves percentages and named channels', () => {
  const title = 'Marketing Specialist';
  const source = {
    ...base,
    role: title,
    projects: 'Community newsletter\n• Wrote articles for local residents.',
    jobs: [{ ...job, title, lines: '• Created campaigns' }],
  };
  const detail =
    'I created email campaigns for 12 retail stores. I interviewed customers to learn about shopping habits. I increased repeat purchases by 12.5%.';
  const { d } = generate(source, title, 'Required: email campaigns and Salesforce.', 'professional', {
    'work-0-0': detail,
  });
  expect(d.jobs[0].lines).not.toMatch(/Created campaigns\.|articles|residents/);
  expect(d.jobs[0].lines.split('\n')).toHaveLength(3);
  expect(d.projects).not.toMatch(/retail|12\.5/);
  expect(plain(d)).not.toContain('Salesforce');
  expect(preservesFacts(detail, d.jobs[0].lines)).toBe(true);
});

it('re-evaluates relevance after answers, only ranking work within its original position', () => {
  const other = { ...job, title: 'Coordinator', lines: '• Arranged workshops for clients.' };
  const source = { ...base, jobs: [{ ...job, lines: '• Built dashboards\n• Prepared reports' }, other] };
  const notes = {
    'work-0-0': 'I built inventory dashboards in Tableau.',
    'work-0-1': 'I prepared monthly revenue reports in Excel.',
  };
  const run = (posting: string) => generate(source, role, posting, 'professional', notes).d;
  const a = run('Required: Excel for revenue reports and SQL.');
  const b = run('Required: Tableau inventory dashboards and Python.');
  expect(a.jobs[0].lines.split('\n')[0]).toMatch(/monthly revenue reports in Excel/);
  expect(b.jobs[0].lines.split('\n')[0]).toMatch(/inventory dashboards in Tableau/);
  expect(a.jobs[0].lines).not.toMatch(/Built dashboards\.|Prepared reports\./);
  expect(a.jobs[1].lines).not.toMatch(/Tableau|Excel/);
  expect(plain(a) + plain(b)).not.toMatch(/SQL|Python/);
  expect(source.jobs[0].lines).toBe('• Built dashboards\n• Prepared reports');
});

it('preserves distinct scope, team attribution, goals and negative statements', () => {
  const lines = '• Cleaned patient datasets for two clinics.';
  const source = { ...base, jobs: [{ ...job, lines }] };
  const note =
    'We cleaned sales data for 3 stores. Our team planned to reduce costs by 10% but did not reach the goal.';
  const d = generate(source, role, jd, 'professional', { 'work-0-0': note }).d;
  expect(d.jobs[0].lines).toContain('patient datasets for two clinics');
  expect(d.jobs[0].lines).toContain('Our team planned');
  expect(d.jobs[0].lines).toContain('did not reach');
  expect(d.summary).not.toContain('10%');
});
