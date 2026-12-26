import { getDocumentProxy } from 'unpdf';

const headings: Record<string, RegExp> = {
  summary:
    /^(?:(?:professional|career|executive|personal|profile|qualifications) )?(?:summary|profile|objective)$|^about me$/,
  experience:
    /^(?:(?:work|employment|relevant|professional|career|industry|internship|volunteer|related|prior|selected) ){0,2}(?:experience|history|employment|work experience)$|^positions held$/,
  education:
    /^(?:education(?: and training)?|academic (?:background|history|qualifications)|educational background|degrees?)$/,
  skills:
    /^(?:(?:technical|core|key|professional|software|computer|hard|soft|relevant) )?(?:skills|competencies|technologies|tools|skills and tools|tools and technologies|skills and technologies|skills and competencies)$/,
  projects: /^(?:(?:personal|technical|key|academic|selected|relevant) )?projects?$/,
  certifications:
    /^(?:professional )?(?:certifications?|certificates?|licen[sc]es?|licen[sc]es and certifications|certifications and licen[sc]es)$/,
};
export function sectionName(line: string): string | undefined {
  const key = line.split(':', 1)[0].trim();
  if (!key || key.length > 70) return;
  const clean = key
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z]+/g, ' ')
    .trim();
  return Object.keys(headings).find((name) => headings[name].test(clean));
}

// Keep source ordering. A wide gutter separates fragments, but doesn't tell us
// which column to read first. Never join content across it or across pages.
export async function extractResumePdf(bytes: Uint8Array, maxChars: number) {
  const pdf = await getDocumentProxy(bytes);
  const chunks: string[] = [];
  let length = 0;
  function append(s: string) {
    length += s.length;
    if (length > maxChars) throw Error('resume_text_too_large');
    if (s) chunks.push(s);
  }
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      try {
        const { items } = await page.getTextContent();
        let last: { x: number; y: number; h: number } | undefined;
        for (const item of items) {
          if (!('str' in item)) continue;
          const [, , , , x, y] = item.transform;
          const h = Math.max(1, Math.abs(item.height));
          if (last && item.str.trim()) {
            const size = Math.max(last.h, h);
            const gap = x - last.x;
            if (Math.abs(last.y - y) > size * 0.52 || gap > size * 2.5 || gap < -size * 2) append('\n');
            else if (gap > size * 0.14 && !/\s$/.test(chunks.at(-1) || '')) append(' ');
          }
          append(item.str);
          if (item.hasEOL) {
            append('\n');
            last = undefined;
          } else if (item.str.trim()) last = { x: x + item.width, y, h };
        }
      } finally {
        page.cleanup();
      }
      if (i < pdf.numPages) append('\n');
    }
    const text = chunks
      .join('')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!text) throw Error('resume_has_no_extractable_text');
    return { text, pageCount: pdf.numPages };
  } finally {
    await pdf.destroy();
  }
}
