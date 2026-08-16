import { Encodings, Font, FontNames } from '@pdf-lib/standard-fonts';
import { parseResumeStructure, resumeLinePresentation, resumeLineTemplateOffset, type ResumeLineRole, type ResumeSection } from './resume-structure';
import { RESUME_TEMPLATE_THEMES, type ResumeTemplate } from './resume-templates';

export type ResumePreviewLine = { text: string; x: number; y: number; size: number; heading: boolean; role: ResumeLineRole; section: ResumeSection | null };

const previewFonts = {
  sans: { regular: Font.load(FontNames.Helvetica), bold: Font.load(FontNames.HelveticaBold) },
  serif: { regular: Font.load(FontNames.TimesRoman), bold: Font.load(FontNames.TimesRomanBold) },
  mono: { regular: Font.load(FontNames.Courier), bold: Font.load(FontNames.CourierBold) },
};
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

function units(value: string): string[] {
  return Array.from(segmenter.segment(value), ({ segment }) => segment);
}

function textWidth(value: string, size: number, family: keyof typeof previewFonts, bold = false): number {
  const font = previewFonts[family][bold ? 'bold' : 'regular'];
  let width = 0;
  let previousName: string | null = null;
  for (const unit of units(value)) {
    const codePoints = Array.from(unit);
    const codePoint = codePoints.length === 1 ? codePoints[0].codePointAt(0)! : -1;
    if (codePoint >= 0 && Encodings.WinAnsi.canEncodeUnicodeCodePoint(codePoint)) {
      const name = Encodings.WinAnsi.encodeUnicodeCodePoint(codePoint).name;
      width += (font.getWidthOfGlyph(name) || 0) + (previousName ? font.getXAxisKerningForPair(previousName, name) || 0 : 0);
      previousName = name;
    } else {
      width += 1000;
      previousName = null;
    }
  }
  return width * size / 1000;
}

function wrapLine(value: string, width: number, size: number, family: keyof typeof previewFonts, bold = false): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const unit of units(value)) {
    const next = current + unit;
    if (current && textWidth(next, size, family, bold) > width) {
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
  let y = theme.top;

  const structuredLines = parseResumeStructure(text);
  for (const [structuredIndex, structuredLine] of structuredLines.entries()) {
    const presentation = resumeLinePresentation(structuredLine.role, theme);
    const xOffset = resumeLineTemplateOffset(structuredLine, theme);
    const bold = structuredLine.role === 'name' || structuredLine.role === 'section-heading' || structuredLine.role === 'experience-heading';
    const followingLines = structuredLines.slice(structuredIndex + 1);
    const nextNonBlankIndex = structuredLine.role === 'section-heading' || structuredLine.role === 'experience-heading'
      ? followingLines.findIndex((line) => line.role !== 'blank')
      : -1;
    const keepWithNextGap = nextNonBlankIndex >= 0
      ? followingLines.slice(0, nextNonBlankIndex + 1).reduce((total, line) => total + resumeLinePresentation(line.role, theme).gap, 0)
      : 0;
    const availableWidth = theme.width - xOffset;
    const wrapped = wrapLine(structuredLine.text || ' ', availableWidth, presentation.size, theme.fontFamily, bold);
    const keepTogether = keepWithNextGap > 0;
    const blockGap = wrapped.length * presentation.gap + keepWithNextGap;
    if (keepTogether && y < theme.margin + blockGap) {
      pages.push([]);
      y = theme.top;
    }
    for (const line of wrapped) {
      if (y < theme.margin + presentation.gap) {
        pages.push([]);
        y = theme.top;
      }
      const width = textWidth(line, presentation.size, theme.fontFamily, bold);
      const centered = (presentation.decoratedHeading && theme.headingAlign === 'center')
        || ((structuredLine.role === 'name' || structuredLine.role === 'contact') && theme.headerAlign === 'center');
      const x = centered
        ? Math.max(theme.margin, (612 - width) / 2)
        : theme.margin + xOffset;
      pages.at(-1)!.push({
        text: line,
        x,
        y,
        size: presentation.size,
        heading: presentation.decoratedHeading,
        role: structuredLine.role,
        section: structuredLine.section,
      });
      y -= presentation.gap;
    }
  }
  return pages;
}
