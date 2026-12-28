// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { detailPrompt, withDetails, versionChanges } from './builder-versions';
import { empty, position, plain } from './builder-model';
import { fitResume } from './builder-finish';
import { outline, writingBlocks } from './builder-generation';
import { noSignals } from './builder-guide';
import { renderResume } from './builder-pdf';
import { extractResumePdf } from './server/ats-document';

const d = {
  ...empty('tech'),
  name: 'Pat',
  role: 'Software Engineer',
  jobs: [
    { ...position(), title: 'Senior Developer', company: 'Studio', lines: '• Cut build time by 18%.' },
    { ...position(), title: 'Developer', company: 'Demo', lines: '• Maintained a service.' },
  ],
};
const font = async () => {
  throw Error('Unexpected glyph');
};
describe('Review and confirm a full rewrite', () => {
  it('only supplements the sparse role and restores the exact input on cancel', () => {
    const original = structuredClone(d);
    const q = detailPrompt(d);
    expect(q).toMatchObject({ index: 1, context: 'Developer · Demo' });
    expect(withDetails(d, q, ['', ''])).toBe(d);
    const richer = withDetails(d, q, ['Built release checks.', 'Built release checks.']);
    expect(richer.jobs[0]).toBe(d.jobs[0]);
    const plan = outline(richer, 'Advanced', d.role, noSignals);
    expect(plan.input.blocks[1].lines).toEqual(['Maintained a service.', 'Built release checks.']);
    expect(JSON.stringify(plan.input)).not.toMatch(/Demo|Studio/);
    expect(plan.merge(richer, []).version.jobs[1].lines).toContain('release checks');
    expect(d).toEqual(original);
    expect(versionChanges(d, richer).map((v) => v.label)).toEqual(['Work experience']);
    expect(versionChanges(d, d)).toEqual([]);
  });
  it.each(['Survey\n• Interviewed students.', 'Interviewed students.'])(
    'keeps the source in plain or headed projects %s',
    (projects) => {
      const draft = { ...empty(), projects };
      const expanded = withDetails(draft, detailPrompt(draft), ['Summarized feedback.']);
      expect(writingBlocks(expanded).blocks[0].lines).toEqual(['Interviewed students.', 'Summarized feedback.']);
      expect(expanded.projects.startsWith(projects)).toBe(true);
    },
  );
  it('skips completed examples and rejects contact information in optional answers', () => {
    expect(detailPrompt({ ...d, jobs: d.jobs.slice(0, 1) })).toBeUndefined();
    expect(() =>
      outline(withDetails(d, detailPrompt(d), ['Email pat@example.org']), 'Advanced', d.role, noSignals),
    ).toThrow(/contact/);
  });
  it('shows only real changes, including removed sections', () => {
    expect(versionChanges({ ...d, skills: 'Java' }, { ...d, summary: 'Developer' })).toEqual([
      { label: 'Summary', before: '', after: 'Developer' },
      { label: 'Skills', before: 'Java', after: '' },
    ]);
  });
});

describe('Page selection and print layout', () => {
  it.each(['standard', 'application', 'portfolio'] as const)(
    'keeps project names with long first bullets across page breaks in %s',
    async (layout) => {
      const projects = Array.from(
        { length: 10 },
        (_, i) =>
          'Project ' +
          i +
          ' overview\n• Investigated customer onboarding issues with support and design teams, compared task completion reports, documented the most common sources of friction and presented evidence for a new workflow to the product review committee. Endnote.',
      ).join('\n\n');
      const { pages } = await renderResume({ ...d, layout, projects, spacing: 'roomy' }, font);
      expect(pages.length).toBeGreaterThan(1);
      for (const page of pages) {
        const rows = page.filter((r) => r.text);
        const headers = rows.filter((r) => r.text?.startsWith('Project '));
        expect(rows.filter((r) => r.text?.includes('Endnote.'))).toHaveLength(headers.length);
        expect(rows.at(-1)?.text).not.toMatch(/^(WORK EXPERIENCE|PROJECTS)$/);
      }
    },
  );
  const row = (y: number, text = 'content') => ({ x: 45, y, text, fill: '#000', size: 11, bold: true });
  it('checks all pages and rejects a clipped first page or an orphan heading', async () => {
    const last = [row(680), row(580), row(330), row(215)];
    const selected = await fitResume(d, 'professional', [], true, async (c) => [
      c.theme === 'tech'
        ? [row(700), row(50, 'WORK EXPERIENCE')]
        : c.layout === 'application'
          ? [row(700), row(80)]
          : [row(700), row(20)],
      last,
    ]);
    expect(selected.layout).toBe('application');
  });
  it('prefers measured readable whitespace without extra pages', async () => {
    const picked = await fitResume(d, 'professional', [], true, async (c) => [
      [row(700), row(c.spacing === 'roomy' ? 140 : 370)],
    ]);
    expect(picked).toMatchObject({ spacing: 'roomy', theme: 'tech' });
    expect(plain(picked)).toBe(plain(d));
  });
  it('keeps short wrapped bullets, job headings and percentages together in a long PDF', async () => {
    const jobs = Array.from({ length: 11 }, (_, i) => ({
      title: 'Manager ' + i,
      company: 'Branch',
      dates: '2021 – 2023',
      lines:
        '• Reviewed ' +
        i +
        ' customer case files with the operations team to resolve account issues and coordinate handoffs to technical support staff. Reduced delays by 27%.\n• Scheduled the weekly team meeting.',
    }));
    const out = await renderResume({ ...d, jobs, spacing: 'roomy' }, font);
    expect(out.pages.length).toBeGreaterThan(1);
    const { text } = await extractResumePdf(out.pdf, 24000, 'builder');
    expect(text.match(/27%/g)).toHaveLength(jobs.length);
    for (const page of out.pages) {
      const rows = page.filter((r) => r.text);
      expect(rows.every((r) => r.y >= 40 && r.x + (r.length || 0) < 600)).toBe(true);
      const headers = rows.filter((r) => r.text?.startsWith('Manager '));
      expect(rows.filter((r) => r.bold && r.text === '27%.')).toHaveLength(headers.length);
      expect(rows.filter((r) => r.text?.includes('customer case'))).toHaveLength(headers.length);
    }
  });
});
