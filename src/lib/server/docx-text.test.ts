// @vitest-environment node
import { it, expect } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { extractDocxText, buildDiagnostic } from './resume-pipeline';

const props = (id = 3) => `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`;
const style = '<w:pStyle w:val="Derived"/>';
const paragraph = (properties: string, text: string) =>
  `<w:p><w:pPr>${properties}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
function doc(ps: string, fmt = 'bullet', prefix = '') {
  return zipSync({
    'word/document.xml': strToU8(
      prefix + '<?xml version="1.0"?><w:document><w:body>' + ps + '</w:body></w:document>',
    ),
    'word/styles.xml': strToU8(
      `<w:styles><w:style w:type="paragraph" w:styleId="Derived"><w:basedOn w:val="ListBullet"/></w:style><w:style w:type="paragraph" w:styleId="ListBullet"><w:pPr>${props()}</w:pPr></w:style></w:styles>`,
    ),
    'word/numbering.xml': strToU8(
      `<w:numbering><w:abstractNum w:abstractNumId="4"><w:lvl w:ilvl="0"><w:numFmt w:val="${fmt}"/></w:lvl></w:abstractNum><w:num w:numId="3"><w:abstractNumId w:val="4"/></w:num></w:numbering>`,
    ),
  });
}

it.each(['bullet', 'decimal'])('keeps native %s and inherited Word lists equivalent to visible markers', (fmt) => {
  const roles = ['Built dashboards.', 'Reduced reporting time by 25%.', 'Created forecasts.', 'Shared findings.'];
  const intro = ['maya@example.org', 'Summary', 'Experience', 'Education', 'Skills']
    .map((t) => paragraph('', t))
    .join('');
  const raw = extractDocxText(doc(intro + roles.map((t) => paragraph('', '• ' + t)).join('')));
  const styled = extractDocxText(
    doc(intro + roles.map((t, i) => paragraph(i % 2 ? style : props(), t)).join(''), fmt),
  );
  expect(styled).toBe(raw);
  const result=buildDiagnostic(styled);
  expect(result).toEqual(buildDiagnostic(raw));
  // All four markers occur under Skills. Empty work headings earn no points.
  expect(result).toMatchObject({rulesVersion:'ats-d-v4.0',score:20,metrics:{bullets:4},quality:{examples:0}});
});
it('respects numbering removal, missing references and manual markers', () => {
  const text = extractDocxText(
    doc(
      paragraph(style + props(0), 'Plain') +
        paragraph(props(999), 'Unknown') +
        paragraph(style, '• Already marked') +
        paragraph(style, ''),
    ),
  );
  expect(text).toBe('Plain\nUnknown\n• Already marked');
  expect(extractDocxText(doc(paragraph(style, 'Normal'), 'none'))).toBe('Normal');
});
it('keeps text from older exported resumes and excludes removed text', () => {
  expect(
    extractDocxText(
      doc(
        paragraph('', 'Summary') + '<w:del>' + paragraph(style, 'Deleted') + '</w:del>',
        'bullet',
        '<!-- template:classic -->',
      ),
    ),
  ).toBe('Summary');
  expect(() => extractDocxText(doc(paragraph('', 'Plain'), 'bullet', '<!DOCTYPE x>'))).toThrow('docx_unsafe_xml');
});
