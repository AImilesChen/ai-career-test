import { describe, expect, it } from 'vitest';
import { buildResumePreviewPages } from './resume-preview';
import { RESUME_TEMPLATE_THEMES } from './resume-templates';

describe('final resume preview pagination', () => {
  it('uses the same template geometry and page-break floor as the PDF renderer', () => {
    const text = ['JANE DOE', 'SUMMARY', ...Array.from({ length: 90 }, (_, index) => `Delivered approved outcome ${index + 1}.`)].join('\n');
    const pages = buildResumePreviewPages(text, 'modern');
    const theme = RESUME_TEMPLATE_THEMES.modern;

    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0][0]).toMatchObject({ text: 'JANE DOE', x: theme.margin, y: theme.top, size: theme.nameSize, heading: false });
    expect(pages.flat().every((line) => line.y >= theme.margin)).toBe(true);
    expect(pages[1][0].y).toBe(theme.top);
    expect(pages.flat().find((line) => line.text === 'SUMMARY')).toMatchObject({ size: theme.headingSize, heading: true });
  });

  it('reflows immediately from the selected template geometry', () => {
    const text = `EXPERIENCE\n${'Approved impact statement. '.repeat(40)}`;
    const modern = buildResumePreviewPages(text, 'modern').flat();
    const technical = buildResumePreviewPages(text, 'tech').flat();

    expect(modern[0].x).toBe(RESUME_TEMPLATE_THEMES.modern.margin);
    expect(technical[0].x).toBe(RESUME_TEMPLATE_THEMES.tech.margin);
    expect(technical.length).not.toBe(modern.length);
  });

  it('keeps the classic chronology rail clear of experience text', () => {
    const lines = buildResumePreviewPages('ALEX CHEN\nEXPERIENCE\nLead Engineer | Northstar\n2023 – Present\n• Delivered growth.', 'classic').flat();
    const experienceLines = lines.filter((line) => line.section === 'experience' && line.role !== 'section-heading' && line.role !== 'blank');
    expect(experienceLines.length).toBeGreaterThan(0);
    expect(experienceLines.every((line) => line.x >= RESUME_TEMPLATE_THEMES.classic.margin + 16)).toBe(true);
  });

  it('uses bold font metrics so classic heading wrapping matches the final PDF', () => {
    const pages = buildResumePreviewPages(`${'W'.repeat(24)}\nSUMMARY\nLeader`, 'classic');
    const nameLines = pages.flat().filter((line) => line.role === 'name');
    expect(nameLines).toHaveLength(2);
  });
});
