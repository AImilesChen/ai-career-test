import { getDocumentProxy } from 'unpdf';

export { sectionName } from '../resume-headings';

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
