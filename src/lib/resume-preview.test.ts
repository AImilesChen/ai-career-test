import { describe, expect, it } from 'vitest';
import { buildResumePreviewPages } from './resume-preview';
import { RESUME_TEMPLATE_THEMES } from './resume-templates';

describe('final resume preview pagination', () => {
  it('uses the same template geometry and page-break floor as the PDF renderer', () => {
    const text = ['JANE DOE', 'SUMMARY', ...Array.from({ length: 90 }, (_, index) => `Delivered approved outcome ${index + 1}.`)].join('\n');
    const pages = buildResumePreviewPages(text, 'modern');
    const theme = RESUME_TEMPLATE_THEMES.modern;

    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0][0]).toMatchObject({ text: 'JANE DOE', x: theme.margin, y: theme.top, size: theme.headingSize + 6, heading: false });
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
});
