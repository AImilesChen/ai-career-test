import { Encodings, Font, FontNames } from '@pdf-lib/standard-fonts';
import { RESUME_TEMPLATE_THEMES, type ResumeTemplate } from './resume-templates';

export type ResumePreviewLine = { text: string; x: number; y: number; size: number; heading: boolean };

const helvetica = Font.load(FontNames.Helvetica);
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
const headingPattern = /^(summary|experience|education|skills|projects|certifications)$/i;

function units(value: string): string[] {
  return Array.from(segmenter.segment(value), ({ segment }) => segment);
}

function textWidth(value: string, size: number): number {
  let width = 0;
  let previousName: string | null = null;
  for (const unit of units(value)) {
    const codePoints = Array.from(unit);
    const codePoint = codePoints.length === 1 ? codePoints[0].codePointAt(0)! : -1;
    if (codePoint >= 0 && Encodings.WinAnsi.canEncodeUnicodeCodePoint(codePoint)) {
      const name = Encodings.WinAnsi.encodeUnicodeCodePoint(codePoint).name;
      width += (helvetica.getWidthOfGlyph(name) || 0) + (previousName ? helvetica.getXAxisKerningForPair(previousName, name) || 0 : 0);
      previousName = name;
    } else {
      width += 1000;
      previousName = null;
    }
  }
  return width * size / 1000;
}

function wrapLine(value: string, width: number, size: number): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const unit of units(value)) {
    const next = current + unit;
    if (current && textWidth(next, size) > width) {
      chunks.push(current);
      current = unit;
    } else current = next;
  }
  chunks.push(current || ' ');
  return chunks;
}

export function buildResumePreviewPages(text: string, template: ResumeTemplate): ResumePreviewLine[][] {
  const theme = RESUME_TEMPLATE_THEMES[template];
  const pages: ResumePreviewLine[][] = [[]];
  let page = pages[0];
  let y = theme.top;
  for (const raw of text.split('\n')) {
    for (const line of wrapLine(raw, theme.width, theme.size)) {
      if (y < theme.margin) {
        page = [];
        pages.push(page);
        y = theme.top;
      }
      const heading = headingPattern.test(line.trim());
      const size = heading ? theme.headingSize : theme.size;
      const x = heading && theme.headingAlign === 'center'
        ? theme.margin + Math.max(0, (theme.width - textWidth(line, size)) / 2)
        : theme.margin;
      page.push({ text: line, x, y, size, heading });
      y -= heading ? theme.headingGap : theme.lineHeight;
    }
  }
  return pages;
}
