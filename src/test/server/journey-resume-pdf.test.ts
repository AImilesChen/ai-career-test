import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { extractText } from 'unpdf';
import { buildPdf } from '@/lib/server/resume-pipeline';
import { testResumeFontLoader } from '../helpers/resume-font-loader';

describe('Resume Builder v2 PDF evidence', () => {
  it('produces an openable PDF containing only the confirmed resume text supplied to the exporter', async () => {
    const text = 'EXPERIENCE\nLed a documented launch with confirmed scope.\n\nSKILLS\nProduct discovery';
    const bytes = await buildPdf(text, 'modern', testResumeFontLoader);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBeGreaterThan(0);
    const extracted = await extractText(bytes, { mergePages: true });
    expect(extracted.text).toContain('Led a documented launch with confirmed scope.');
    expect(extracted.text).toContain('Product discovery');
  });

  it('preserves Chinese, accented Latin, metrics, emoji, and embeds real font programs', async () => {
    const text = '个人简介\n陈敏建 · São Paulo\n\n工作经历\n在深圳科技有限公司负责产品研发与增长20% 🚀\nExpérience à Montréal — café';
    const bytes = await buildPdf(text, 'modern', testResumeFontLoader);
    const pdfSource = new TextDecoder('latin1').decode(bytes);
    expect(pdfSource).toContain('/FontFile2');
    expect(pdfSource).not.toContain('ArialUnicodeMS');
    const extracted = await extractText(bytes, { mergePages: true });
    expect(extracted.text).toContain('陈敏建');
    expect(extracted.text).toContain('深圳科技有限公司');
    expect(extracted.text).toContain('负责产品研发与增长20% 🚀');
    expect(extracted.text).toContain('São Paulo');
    expect(extracted.text).toContain('Expérience à Montréal');
  });
});
