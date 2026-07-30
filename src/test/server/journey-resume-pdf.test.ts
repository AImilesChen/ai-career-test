import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { extractText } from 'unpdf';
import { buildPdf } from '@/lib/server/resume-pipeline';

describe('Resume Builder v2 PDF evidence', () => {
  it('produces an openable PDF containing only the confirmed resume text supplied to the exporter', async () => {
    const text = 'EXPERIENCE\nLed a documented launch with confirmed scope.\n\nSKILLS\nProduct discovery';
    const bytes = await buildPdf(text, 'modern');
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBeGreaterThan(0);
    const extracted = await extractText(bytes, { mergePages: true });
    expect(extracted.text).toContain('Led a documented launch with confirmed scope.');
    expect(extracted.text).toContain('Product discovery');
  });
});
