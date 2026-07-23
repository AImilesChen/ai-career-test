import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { extractText } from 'unpdf';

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

export async function buildPdf(text: string, template: ExportTemplate): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const accent = template === 'modern' ? rgb(0.08, 0.35, 0.55) : rgb(0.1, 0.1, 0.1);
  const margin = 54, width = 504, size = 10.5, lineHeight = 15;
  let page = pdf.addPage([612, 792]), y = 738;
  for (const raw of text.split('\n')) {
    const chunks: string[] = []; let current = '';
    for (const word of raw.split(/\s+/)) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && current) { chunks.push(current); current = word; } else current = next;
    }
    chunks.push(current || ' ');
    for (const line of chunks) {
      if (y < margin) { page = pdf.addPage([612, 792]); y = 738; }
      const heading = /^(summary|experience|education|skills|projects|certifications)$/i.test(line.trim());
      page.drawText(line.replace(/[^\x20-\x7E]/g, (c) => c === '•' ? '-' : ''), { x: margin, y, size: heading ? 12 : size, font: heading ? bold : font, color: heading ? accent : rgb(0.08, 0.08, 0.08), maxWidth: width });
      y -= heading ? 20 : lineHeight;
    }
  }
  return pdf.save({ useObjectStreams: false });
}
