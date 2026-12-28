import { labels, sectionOrder, type Draft } from './builder-model';
import { strToU8, zipSync } from 'fflate';
import type { ResumeTemplate } from './resume-templates';

const esc = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
function docxXml(text: string): string {
  const paragraphs = text
    .split('\n')
    .map((line) => `<w:p><w:r><w:t xml:space="preserve">${esc(line)}</w:t></w:r></w:p>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr></w:body></w:document>`;
}
export function buildDocx(text: string, template?: ResumeTemplate): Uint8Array {
  return packageDocx(docxXml(text), template);
}
function packageDocx(xml: string, template?: ResumeTemplate) {
  const templateMarker = template ? `<!-- template:${template} -->` : '';
  return zipSync(
    {
      '[Content_Types].xml': strToU8(
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      ),
      '_rels/.rels': strToU8(
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      ),
      'word/document.xml': strToU8(`${xml}${templateMarker}`),
    },
    {
      level: 6,
      // Rebuilding pasted text for a retry must preserve the upload checksum.
      mtime: template ? undefined : new Date(2000, 0, 1),
    },
  );
}

// The builder exports editable paragraphs in the same reading order as plain().
// Keep the general ATS text exporter and its deterministic byte format separate.
export function buildBuilderDocx(d: Draft) {
  const accent = { forest: '006454', navy: '215782', clay: '98412A', ink: '363636' }[d.tone || 'forest'];
  const face = d.typeface === 'Serif' ? 'Georgia' : 'Calibri';
  const size = 22 + (d.scale || 0) * 2,
    gap = { compact: 38, standard: 64, roomy: 92 }[d.spacing];
  const margin = 20 * (d.inset || 45);
  const body: string[] = [];
  function paragraph(
    text: string,
    kind: 'name' | 'role' | 'contact' | 'heading' | 'job' | 'dates' | 'body' = 'body',
  ) {
    const header = kind === 'heading';
    const points =
      kind === 'name' ? 43 : kind === 'role' ? 26 : kind === 'dates' || kind === 'contact' ? 20 : size;
    const tone = header || kind === 'role' ? accent : kind === 'contact' || kind === 'dates' ? '476060' : '162E36';
    const keep = ['name', 'heading', 'job', 'dates'].includes(kind);
    const bold = ['name', 'heading', 'role', 'job'].includes(kind);
    const rule = header
      ? '<w:pBdr><w:bottom w:val="single" w:sz="5" w:space="3" w:color="' + accent + '"/></w:pBdr>'
      : '';
    const indent = /^[•*-]\s/.test(text) ? '<w:ind w:left="220" w:hanging="220"/>' : '';
    const clean = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    body.push(
      '<w:p><w:pPr>' +
        (keep ? '<w:keepNext/>' : '') +
        '<w:widowControl/>' +
        rule +
        '<w:spacing w:before="' +
        (header ? gap * 3 : kind === 'job' ? gap : 0) +
        '" w:after="' +
        (header ? gap + 90 : gap) +
        '" w:line="260" w:lineRule="auto"/>' +
        indent +
        '</w:pPr><w:r><w:rPr><w:rFonts w:ascii="' +
        face +
        '" w:hAnsi="' +
        face +
        '"/>' +
        (bold ? '<w:b/>' : '') +
        '<w:color w:val="' +
        tone +
        '"/><w:sz w:val="' +
        points +
        '"/></w:rPr><w:t xml:space="preserve">' +
        esc(clean) +
        '</w:t></w:r></w:p>',
    );
  }
  function lines(value: string, kind?: Parameters<typeof paragraph>[1]) {
    if (value.trim()) for (const line of value.split('\n')) paragraph(line, kind);
  }
  lines(d.name, 'name');
  lines(d.role, 'role');
  lines(d.contact, 'contact');
  for (const key of sectionOrder(d)) {
    if (key === 'experience') {
      const jobs = d.jobs.filter((j) => [j.title, j.company, j.dates, j.lines].some((v) => v.trim()));
      if (!jobs.length) continue;
      paragraph(labels[key].toUpperCase(), 'heading');
      for (const j of jobs) {
        lines([j.title, j.company].filter(Boolean).join(' | '), 'job');
        lines(j.dates, 'dates');
        lines(j.lines);
      }
    } else if (d[key].trim()) {
      paragraph(labels[key].toUpperCase(), 'heading');
      lines(d[key]);
    }
  }
  const page =
    '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="' +
    margin +
    '" w:right="' +
    margin +
    '" w:bottom="' +
    margin +
    '" w:left="' +
    margin +
    '" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr>';
  return packageDocx(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      body.join('') +
      page +
      '</w:body></w:document>',
    d.theme,
  );
}
