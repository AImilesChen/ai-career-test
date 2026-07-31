import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, rgb } from 'pdf-lib';
import { gunzipSync, strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { extractText } from 'unpdf';
import { env } from './env';

export type ExportTemplate = 'modern' | 'classic' | 'minimal';
export type EvidenceState = 'supported' | 'missing_wording' | 'missing_evidence' | 'ambiguous';
export interface Requirement { id: string; term: string; }
export interface Evidence { requirementId: string; spanIds: string[]; state: EvidenceState; rationale: string; }
export interface PipelineSuggestion { sourceSpanIds: string[]; requirementIds: string[]; sourceText: string; proposedText: string; rationale: string; }

const MAX_PARSED_CHARS = 250_000;
const STOP = new Set(['about','after','also','and','are','but','for','from','have','into','need','our','that','the','their','this','with','will','you','your','experience','years','work','role']);
const normalize = (value: string) => value.replace(/\r/g, '').replace(/[\t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const words = (value: string): string[] => value.toLowerCase().match(/[a-z][a-z0-9+#.-]{2,}/g) || [];
const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; pageCount: number }> {
  const parsed = await extractText(bytes, { mergePages: true });
  const text = normalize(parsed.text);
  if (!text) throw new Error('resume_has_no_extractable_text');
  if (text.length > MAX_PARSED_CHARS) throw new Error('resume_text_too_large');
  return { text, pageCount: parsed.totalPages };
}

export function extractDocxText(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { throw new Error('docx_archive_invalid'); }
  const document = files['word/document.xml'];
  if (!document) throw new Error('docx_document_missing');
  const xml = strFromU8(document);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('docx_unsafe_xml');
  const text = normalize(xml
    .replace(/<w:tab\s*\/>/g, '\t').replace(/<w:br\s*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'));
  if (!text) throw new Error('resume_has_no_extractable_text');
  if (text.length > MAX_PARSED_CHARS) throw new Error('resume_text_too_large');
  return text;
}

export function buildDiagnostic(text: string) {
  const lower = text.toLowerCase();
  const known = ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'];
  const sections = known.filter((section) => new RegExp(`(^|\\n)${section}(?:\\s|:|$)`, 'i').test(text));
  const bullets = text.split('\n').filter((line) => /^\s*(?:[-•*]|\d+[.)])\s+/.test(line)).length;
  const quantified = (text.match(/\b\d+(?:\.\d+)?%|\$[\d,.]+|\b\d+[xX]\b/g) || []).length;
  const contact = { email: /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/.test(text), phone: /(?:\+?\d[\d ()-]{7,}\d)/.test(text) };
  const issues: Array<{ code: string; severity: 'info'|'warning'; message: string }> = [];
  if (!sections.includes('experience')) issues.push({ code: 'missing_experience_heading', severity: 'warning', message: 'Add a clearly labeled Experience section if applicable.' });
  if (!sections.includes('education')) issues.push({ code: 'missing_education_heading', severity: 'warning', message: 'Add a clearly labeled Education section if applicable.' });
  if (!contact.email && !contact.phone) issues.push({ code: 'contact_not_detected', severity: 'warning', message: 'No email or phone number was detected.' });
  if (lower.length < 300) issues.push({ code: 'limited_detail', severity: 'info', message: 'The resume contains limited extractable detail.' });
  const score = Math.max(0, Math.min(100, 35 + sections.length * 8 + (contact.email ? 8 : 0) + Math.min(12, bullets * 2) + Math.min(12, quantified * 4)));
  return { score, sections, metrics: { characters: text.length, words: words(text).length, bullets, quantifiedStatements: quantified }, contactDetected: contact, issues };
}

export function mapEvidence(resume: string, jd: string): { requirements: Requirement[]; evidence: Evidence[] } {
  const frequency = new Map<string, number>();
  for (const token of words(jd)) if (!STOP.has(token)) frequency.set(token, (frequency.get(token) || 0) + 1);
  const terms = [...frequency].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20).map(([term]) => term);
  const lines = resume.split('\n').map((line) => line.trim()).filter(Boolean);
  const requirements = terms.map((term, i) => ({ id: `req-${i + 1}`, term }));
  const evidence = requirements.map((requirement) => {
    const spans = lines.map((line, i) => ({ line, i })).filter(({ line }) => words(line).includes(requirement.term));
    return { requirementId: requirement.id, spanIds: spans.map(({ i }) => `span-${i + 1}`), state: spans.length ? 'supported' as const : 'missing_evidence' as const, rationale: spans.length ? `The source resume explicitly contains “${requirement.term}”.` : `The source resume does not contain evidence for “${requirement.term}”.` };
  });
  return { requirements, evidence };
}

export function proposeTailoring(resume: string, jd: string): PipelineSuggestion[] {
  const mapped = mapEvidence(resume, jd);
  const supported = new Map(mapped.evidence.filter((item) => item.state === 'supported').map((item) => [item.requirementId, item]));
  const lines = resume.split('\n');
  const proposals: PipelineSuggestion[] = [];
  for (let i = 0; i < lines.length && proposals.length < 12; i++) {
    const source = lines[i].trim();
    if (!source || source.length < 20 || /^(experience|education|skills|summary|projects)$/i.test(source)) continue;
    const requirementIds = mapped.requirements.filter((r) => supported.has(r.id) && words(source).includes(r.term)).map((r) => r.id);
    if (!requirementIds.length) continue;
    const bare = source.replace(/^[-•*]\s*/, '');
    const proposed = `• ${bare.charAt(0).toUpperCase()}${bare.slice(1)}`;
    if (proposed === source) continue;
    proposals.push({ sourceSpanIds: [`span-${i + 1}`], requirementIds, sourceText: source, proposedText: proposed, rationale: 'Formatting emphasis only; every factual word comes from this source line.' });
  }
  return proposals;
}

export function renderAcceptedVersion(source: string, suggestions: Array<PipelineSuggestion & { decision: string }>): string {
  let result = source;
  for (const suggestion of suggestions.filter((item) => item.decision === 'accepted')) {
    const index = result.indexOf(suggestion.sourceText);
    if (index >= 0) result = result.slice(0, index) + suggestion.proposedText + result.slice(index + suggestion.sourceText.length);
  }
  return result;
}

function docxXml(text: string): string {
  const paragraphs = text.split('\n').map((line) => `<w:p><w:r><w:t xml:space="preserve">${esc(line)}</w:t></w:r></w:p>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr></w:body></w:document>`;
}
export function buildDocx(text: string, template: ExportTemplate): Uint8Array {
  const templateMarker = `<!-- template:${template} -->`;
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(`${templateMarker}${docxXml(text)}`),
  }, { level: 6 });
}

type EmbeddedResumeFonts = {
  latin: PDFFont;
  cjk: PDFFont;
  emoji: PDFFont;
  latinCodePoints: Set<number>;
  cjkCodePoints: Set<number>;
  emojiCodePoints: Set<number>;
};

export type ResumeFontKey = 'latin' | 'cjk' | 'emoji';
export type ResumeFontLoader = (key: ResumeFontKey) => Promise<Uint8Array>;

const RESUME_FONT_FILES: Record<ResumeFontKey, string> = {
  latin: 'noto-sans-regular.ttf.gz',
  cjk: 'droid-sans-fallback-full.ttf.gz',
  emoji: 'symbola-emoji.ttf.gz',
};

async function loadCompressedResumeFont(key: ResumeFontKey, loader?: ResumeFontLoader): Promise<Uint8Array> {
  if (loader) return loader(key);
  const environment = env();
  if (!environment.ASSETS?.fetch) throw new Error('resume_font_assets_unavailable');
  const response = await environment.ASSETS.fetch(
    new Request(`https://assets.internal/internal-fonts/${RESUME_FONT_FILES[key]}`),
  );
  if (!response.ok) throw new Error(`resume_font_asset_load_failed:${key}:${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function embedResumeFonts(pdf: PDFDocument, loader?: ResumeFontLoader): Promise<EmbeddedResumeFonts> {
  pdf.registerFontkit(fontkit);
  const [latinBytes, cjkBytes, emojiBytes] = await Promise.all([
    loadCompressedResumeFont('latin', loader),
    loadCompressedResumeFont('cjk', loader),
    loadCompressedResumeFont('emoji', loader),
  ]);
  const [latin, cjk, emoji] = await Promise.all([
    pdf.embedFont(gunzipSync(latinBytes), { subset: true }),
    pdf.embedFont(gunzipSync(cjkBytes), { subset: true }),
    pdf.embedFont(gunzipSync(emojiBytes), { subset: true }),
  ]);
  return {
    latin,
    cjk,
    emoji,
    latinCodePoints: new Set(latin.getCharacterSet()),
    cjkCodePoints: new Set(cjk.getCharacterSet()),
    emojiCodePoints: new Set(emoji.getCharacterSet()),
  };
}

function fontForCharacter(character: string, fonts: EmbeddedResumeFonts): PDFFont {
  const codePoint = character.codePointAt(0)!;
  if (codePoint > 0xffff && fonts.emojiCodePoints.has(codePoint)) return fonts.emoji;
  if (fonts.latinCodePoints.has(codePoint)) return fonts.latin;
  if (fonts.cjkCodePoints.has(codePoint)) return fonts.cjk;
  if (fonts.emojiCodePoints.has(codePoint)) return fonts.emoji;
  throw new Error(`pdf_font_unsupported_character:${codePoint.toString(16)}`);
}

function textWidth(value: string, size: number, fonts: EmbeddedResumeFonts): number {
  return [...value].reduce((width, character) => width + fontForCharacter(character, fonts).widthOfTextAtSize(character, size), 0);
}

function wrapPdfLine(value: string, width: number, size: number, fonts: EmbeddedResumeFonts): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const character of [...value]) {
    const next = current + character;
    if (current && textWidth(next, size, fonts) > width) {
      chunks.push(current);
      current = character;
    } else {
      current = next;
    }
  }
  chunks.push(current || ' ');
  return chunks;
}

export async function buildPdf(text: string, template: ExportTemplate, fontLoader?: ResumeFontLoader): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setProducer('AI Career Test Resume Builder');
  pdf.setCreator('AI Career Test');
  const fonts = await embedResumeFonts(pdf, fontLoader);
  const accent = template === 'modern' ? rgb(0.08, 0.35, 0.55) : rgb(0.1, 0.1, 0.1);
  const bodyColor = rgb(0.08, 0.08, 0.08);
  const margin = 54;
  const width = 504;
  const size = 10.5;
  const lineHeight = 15;
  let page = pdf.addPage([612, 792]);
  let y = 738;
  for (const raw of text.split('\n')) {
    for (const line of wrapPdfLine(raw, width, size, fonts)) {
      if (y < margin) {
        page = pdf.addPage([612, 792]);
        y = 738;
      }
      const heading = /^(summary|experience|education|skills|projects|certifications)$/i.test(line.trim());
      const lineSize = heading ? 12 : size;
      let x = margin;
      let run = '';
      let runFont: PDFFont | null = null;
      const flush = () => {
        if (!run || !runFont) return;
        page.drawText(run, { x, y, size: lineSize, font: runFont, color: heading ? accent : bodyColor });
        x += runFont.widthOfTextAtSize(run, lineSize);
        run = '';
      };
      for (const character of [...line]) {
        const nextFont = fontForCharacter(character, fonts);
        if (runFont && nextFont !== runFont) flush();
        runFont = nextFont;
        run += character;
      }
      flush();
      y -= heading ? 20 : lineHeight;
    }
  }
  return pdf.save({ useObjectStreams: false });
}
