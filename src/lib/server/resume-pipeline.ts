import { parseResumeStructure, resumeLinePresentation, resumeLineTemplateOffset } from '@/lib/resume-structure';
import { RESUME_PAGE_SIZE, RESUME_TEMPLATE_THEMES, resumeTemplateWordFont, type ResumeFontFamily, type ResumeTemplate, type ResumeTemplateTheme } from '@/lib/resume-templates';
import { PDFDocument, PDFHexString, PDFName, StandardFonts, beginText, endText, moveText, setFontAndSize, showText, type PDFFont, type PDFPage, rgb } from 'pdf-lib';
import { gunzipSync, strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { extractText } from 'unpdf';
import { env } from './env';
import { SUPPORTED_RESUME_FONT_CHUNKS } from './resume-font-chunks';

export type ExportTemplate = ResumeTemplate;
export type EvidenceState = 'supported' | 'missing_wording' | 'missing_evidence' | 'ambiguous';
export interface Requirement { id: string; term: string; }
export interface Evidence { requirementId: string; spanIds: string[]; state: EvidenceState; rationale: string; }
export interface PipelineSuggestion { sourceSpanIds: string[]; requirementIds: string[]; sourceText: string; proposedText: string; rationale: string; }
export interface ActionableEvidenceGap { id: string; label: string; state: 'missing_evidence' | 'ambiguous'; rationale: string; }

const MAX_PARSED_CHARS = 250_000;
const STOP = new Set(['about','after','also','and','are','but','for','from','have','into','need','our','that','the','their','this','with','will','you','your','experience','years','work','role']);
const normalize = (value: string) => value.replace(/\r/g, '').replace(/[\t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const words = (value: string): string[] => value.toLowerCase().match(/\bai\b|[a-z][a-z0-9+#.-]{2,}/g) || [];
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

const ACTIONABLE_GAP_GROUPS = [
  { id: 'ai-product-delivery', label: 'AI product definition and delivery', anchorTerms: ['ai', 'ai-powered', 'artificial intelligence'], terms: ['ai', 'ai-powered', 'artificial intelligence', 'product', 'define', 'deliver', 'launch'], rationale: 'If this reflects your experience, add the AI product or feature, your responsibility, and the outcome.' },
  { id: 'user-discovery', label: 'User discovery and engagement', terms: ['user', 'customer', 'discovery', 'research', 'engagement', 'retention'], rationale: 'If this reflects your experience, add who you learned from, what you discovered, and what changed.' },
  { id: 'business-communication', label: 'Business communication and stakeholder outcomes', terms: ['business', 'communicate', 'communication', 'stakeholder', 'collaboration', 'cross-functional', 'align'], rationale: 'If this reflects your experience, add the stakeholders, what you aligned or communicated, and the outcome.' },
] as const;
const NON_ACTIONABLE_GAP_TERMS = new Set(['career', 'clear', 'identify', 'strong', 'excellent', 'ability', 'skills', 'responsible']);
const titleCase = (value: string) => value.replace(/\b\w/g, (letter) => letter.toUpperCase());
const includesTerm = (label: string, term: string) => label === term || label.includes(`${term} `) || label.includes(` ${term}`);

export function buildActionableEvidenceGaps(gaps: Array<{ id: string; label: string; state: 'missing_evidence' | 'ambiguous' }>): ActionableEvidenceGap[] {
  const normalized = gaps.map((gap) => ({ ...gap, key: gap.label.trim().toLowerCase() })).filter((gap) => gap.key);
  const used = new Set<string>();
  const grouped: ActionableEvidenceGap[] = [];
  for (const group of ACTIONABLE_GAP_GROUPS) {
    const anchored = !('anchorTerms' in group) || group.anchorTerms.some((term) => normalized.some((gap) => includesTerm(gap.key, term)));
    if (!anchored) continue;
    const matches = normalized.filter((gap) => !used.has(gap.id) && group.terms.some((term) => includesTerm(gap.key, term)));
    if (!matches.length) continue;
    matches.forEach((gap) => used.add(gap.id));
    grouped.push({ id: `gap-${group.id}`, label: group.label, state: matches.some((gap) => gap.state === 'missing_evidence') ? 'missing_evidence' : 'ambiguous', rationale: group.rationale });
  }
  for (const gap of normalized) {
    if (grouped.length >= 3) break;
    if (used.has(gap.id) || NON_ACTIONABLE_GAP_TERMS.has(gap.key)) continue;
    const wordCount = gap.key.split(/\s+/).length;
    const label = wordCount <= 2 ? `${titleCase(gap.key)} experience and outcomes` : titleCase(gap.key);
    if (grouped.some((item) => item.label.toLowerCase() === label.toLowerCase())) continue;
    grouped.push({ id: `gap-${gap.id}`, label, state: gap.state, rationale: 'If this reflects your experience, add the project or situation, what you did, and the outcome.' });
  }
  return grouped.slice(0, 3);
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

function pointsToTwips(points: number): number { return Math.round(points * 20); }
function pointsToHalfPoints(points: number): number { return Math.round(points * 2); }
function rgbHex(rgbValue: readonly [number, number, number]): string {
  return rgbValue.map((channel) => Math.round(channel * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function tintedRgbHex(rgbValue: readonly [number, number, number], tint = 0.9): string {
  return rgbValue.map((channel) => Math.round((channel + (1 - channel) * tint) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const DOCX_STYLE_BY_ROLE = {
  name: 'ResumeName',
  contact: 'ResumeContact',
  'section-heading': 'ResumeSectionHeading',
  'experience-heading': 'ResumeExperienceHeading',
  metadata: 'ResumeMetadata',
  bullet: 'ResumeBullet',
  body: 'ResumeBody',
  blank: 'ResumeBlank',
} as const;

function docxParagraphs(text: string, template: ExportTemplate): string {
  const theme = RESUME_TEMPLATE_THEMES[template];
  return parseResumeStructure(text).map((line) => {
    const sectionStyle = line.section === 'skills' && theme.skillsTreatment === 'grouped'
      ? 'ResumeSkillsGroup'
      : line.section === 'projects' && (theme.projectTreatment === 'stack' || theme.projectTreatment === 'portfolio')
        ? 'ResumeProjectBlock'
        : line.section === theme.focusSection && line.role !== 'section-heading' && line.role !== 'blank'
          ? 'ResumeFocusLine'
          : null;
    const style = sectionStyle || DOCX_STYLE_BY_ROLE[line.role];
    const preservedText = line.text || ' ';
    return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr><w:r><w:t xml:space="preserve">${esc(preservedText)}</w:t></w:r></w:p>`;
  }).join('');
}

function docxStylesXml(template: ExportTemplate): string {
  const theme = RESUME_TEMPLATE_THEMES[template];
  const accent = rgbHex(theme.accent);
  const body = rgbHex(theme.body);
  const bodySize = pointsToHalfPoints(theme.size);
  const headingSize = pointsToHalfPoints(theme.headingSize);
  const lineSpacing = pointsToTwips(theme.lineHeight);
  const headingSpacing = pointsToTwips(theme.headingGap);
  const wordFont = resumeTemplateWordFont(template);
  const headingAlignment = theme.headingAlign === 'center' ? '<w:jc w:val="center"/>' : '';
  const headingBorder = theme.headingDoubleRule
    ? `<w:pBdr><w:top w:val="double" w:sz="4" w:space="3" w:color="${accent}"/><w:bottom w:val="double" w:sz="4" w:space="3" w:color="${accent}"/></w:pBdr>`
    : theme.headingUnderline || template === 'modern' || template === 'executive'
      ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="3" w:color="${accent}"/></w:pBdr>`
      : '';
  const headingFill = theme.headingFill ? `<w:shd w:val="clear" w:color="auto" w:fill="${tintedRgbHex(theme.accent)}"/>` : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${wordFont}" w:hAnsi="${wordFont}" w:eastAsia="Noto Sans CJK SC"/><w:color w:val="${body}"/><w:sz w:val="${bodySize}"/><w:szCs w:val="${bodySize}"/></w:rPr></w:rPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="0" w:line="${lineSpacing}" w:lineRule="exact"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeName"><w:name w:val="Resume Name"/><w:basedOn w:val="Normal"/><w:next w:val="ResumeContact"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:after="${pointsToTwips(5)}" w:line="${pointsToTwips(Math.max(theme.lineHeight + 5, theme.nameSize * 0.92))}" w:lineRule="exact"/>${theme.headerAlign === 'center' ? '<w:jc w:val="center"/>' : ''}</w:pPr><w:rPr><w:b/><w:color w:val="${accent}"/><w:sz w:val="${pointsToHalfPoints(theme.nameSize)}"/><w:szCs w:val="${pointsToHalfPoints(theme.nameSize)}"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeContact"><w:name w:val="Resume Contact"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:after="${pointsToTwips(8)}" w:line="${pointsToTwips(theme.lineHeight + 2)}" w:lineRule="exact"/>${theme.headerAlign === 'center' ? '<w:jc w:val="center"/>' : ''}</w:pPr><w:rPr><w:color w:val="${body}"/><w:sz w:val="${pointsToHalfPoints(Math.max(8.5, theme.size - 0.7))}"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeSectionHeading"><w:name w:val="Resume Section Heading"/><w:basedOn w:val="Normal"/><w:next w:val="ResumeBody"/><w:qFormat/><w:pPr><w:keepNext/>${headingBorder}${headingFill}<w:spacing w:before="${pointsToTwips(7)}" w:after="${Math.max(80, headingSpacing - lineSpacing)}"/>${headingAlignment}</w:pPr><w:rPr><w:b/><w:caps/><w:color w:val="${accent}"/><w:sz w:val="${headingSize}"/><w:szCs w:val="${headingSize}"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeExperienceHeading"><w:name w:val="Resume Experience Heading"/><w:basedOn w:val="Normal"/><w:next w:val="ResumeMetadata"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${pointsToTwips(4)}" w:after="${pointsToTwips(1)}"/></w:pPr><w:rPr><w:b/><w:color w:val="${body}"/><w:sz w:val="${pointsToHalfPoints(theme.size + 0.6)}"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeMetadata"><w:name w:val="Resume Metadata"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:after="${pointsToTwips(2)}"/></w:pPr><w:rPr><w:i/><w:color w:val="666666"/><w:sz w:val="${pointsToHalfPoints(Math.max(8.5, theme.size - 0.4))}"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeBullet"><w:name w:val="Resume Bullet"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="${pointsToTwips(1)}" w:line="${lineSpacing}" w:lineRule="exact"/><w:ind w:left="${pointsToTwips(8)}"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeBody"><w:name w:val="Resume Body"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="${pointsToTwips(1)}" w:line="${lineSpacing}" w:lineRule="exact"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeBlank"><w:name w:val="Resume Blank"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="${pointsToTwips(theme.lineHeight * 0.55)}" w:lineRule="exact"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeFocusLine"><w:name w:val="Resume Focus Line"/><w:basedOn w:val="ResumeBody"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="${tintedRgbHex(theme.accent, 0.94)}"/><w:spacing w:after="${pointsToTwips(1)}" w:line="${lineSpacing}" w:lineRule="exact"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeSkillsGroup"><w:name w:val="Resume Skills Group"/><w:basedOn w:val="ResumeBody"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="${tintedRgbHex(theme.accent, 0.92)}"/><w:ind w:left="${pointsToTwips(5)}"/><w:spacing w:after="${pointsToTwips(1)}" w:line="${lineSpacing}" w:lineRule="exact"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="ResumeProjectBlock"><w:name w:val="Resume Project Block"/><w:basedOn w:val="ResumeBody"/><w:pPr><w:pBdr><w:left w:val="single" w:sz="10" w:space="5" w:color="${accent}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${tintedRgbHex(theme.accent, 0.95)}"/><w:spacing w:after="${pointsToTwips(1)}" w:line="${lineSpacing}" w:lineRule="exact"/></w:pPr></w:style>
</w:styles>`;
}

function docxXml(text: string, template: ExportTemplate): string {
  const theme = RESUME_TEMPLATE_THEMES[template];
  const margin = pointsToTwips(theme.margin);
  const accent = rgbHex(theme.accent);
  const pageBorder = (side: 'top' | 'left' | 'right' | 'bottom', width: number | undefined) => width
    ? `<w:${side} w:val="single" w:sz="${Math.min(96, Math.max(2, Math.round(width * 8)))}" w:space="0" w:color="${accent}"/>`
    : '';
  const pageBorders = theme.topBand || theme.leftRail || theme.rightRail || theme.bottomBand
    ? `<w:pgBorders w:offsetFrom="page">${pageBorder('top', theme.topBand)}${pageBorder('left', theme.leftRail)}${pageBorder('right', theme.rightRail)}${pageBorder('bottom', theme.bottomBand)}</w:pgBorders>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${docxParagraphs(text, template)}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}"/>${pageBorders}</w:sectPr></w:body></w:document>`;
}
export function buildDocx(text: string, template: ExportTemplate): Uint8Array {
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/_rels/document.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
    'word/document.xml': strToU8(docxXml(text, template)),
    'word/styles.xml': strToU8(docxStylesXml(template)),
  }, { level: 6 });
}

type EmojiSequenceFont = {
  unitsPerEm: number;
  layout: (text: string) => {
    glyphs: Array<{ advanceWidth: number; path: { toSVG: () => string } }>;
    positions: Array<{ xAdvance: number; xOffset: number; yOffset: number }>;
  };
};

type EmbeddedResumeFonts = {
  latin: PDFFont;
  latinBold: PDFFont;
  latinCodePoints: Set<number>;
  fallbackByCodePoint: Map<number, PDFFont>;
  emojiSequences: EmojiSequenceFont | null;
};

export type ResumeFontAssetKey = `cjk-u${string}` | `emoji-u${string}` | 'emoji-sequences';
export type ResumeFontLoader = (key: ResumeFontAssetKey) => Promise<Uint8Array>;

function resumeFontAssetPath(key: ResumeFontAssetKey): string {
  if (key === 'emoji-sequences') return 'noto-emoji-sequences.ttf.gz';
  const family = key.startsWith('emoji-') ? 'emoji' : 'cjk';
  return `${family}/${key}.ttf.gz`;
}

async function loadCompressedResumeFont(key: ResumeFontAssetKey, loader?: ResumeFontLoader): Promise<Uint8Array> {
  if (loader) return loader(key);
  const environment = env();
  if (!environment.ASSETS?.fetch) throw new Error('resume_font_assets_unavailable');
  const response = await environment.ASSETS.fetch(
    new Request(`https://assets.internal/internal-fonts/${resumeFontAssetPath(key)}`),
  );
  if (!response.ok) throw new Error(`resume_font_asset_load_failed:${key}:${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

function isEmojiSequenceCharacter(character: string): boolean {
  return /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f\u20e3]/u.test(character);
}

const RESUME_GRAPHEME_SEGMENTER = new Intl.Segmenter('en', { granularity: 'grapheme' });

function resumeTextUnits(value: string): string[] {
  return [...RESUME_GRAPHEME_SEGMENTER.segment(value)].map(({ segment }) => segment);
}

function isEmojiSequence(unit: string): boolean {
  return [...unit].length > 1 && isEmojiSequenceCharacter(unit);
}

function isPdfFormatCharacter(character: string): boolean {
  return /^[\u200d\ufe0e\ufe0f\u20e3]$/u.test(character);
}

function pdfFormatCharacterCode(character: string): string {
  const codes: Record<string, string> = { '\u200d': '01', '\u20e3': '02', '\ufe0e': '03', '\ufe0f': '04' };
  const code = codes[character];
  if (!code) throw new Error('pdf_format_character_unsupported');
  return code;
}

function registerPdfFormatFont(pdf: PDFDocument) {
  const context = pdf.context;
  const emptyGlyph = context.register(context.stream(''));
  const toUnicode = context.register(context.stream(`/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /ResumeEmojiFormat def
/CMapType 2 def
1 begincodespacerange
<01> <04>
endcodespacerange
4 beginbfchar
<01> <200D>
<02> <20E3>
<03> <FE0E>
<04> <FE0F>
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`));
  const font = context.register(context.obj({
    Type: 'Font',
    Subtype: 'Type3',
    FontBBox: [0, 0, 0, 0],
    FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
    CharProcs: { zwj: emptyGlyph, keycap: emptyGlyph, vs15: emptyGlyph, vs16: emptyGlyph },
    Encoding: { Type: 'Encoding', Differences: [1, 'zwj', 'keycap', 'vs15', 'vs16'] },
    FirstChar: 1,
    LastChar: 4,
    Widths: [0, 0, 0, 0],
    Resources: {},
    ToUnicode: toUnicode,
  }));
  return { name: PDFName.of('ResumeEmojiFormat'), ref: font };
}

function utf16BeHex(value: string): string {
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    result += value.charCodeAt(index).toString(16).padStart(4, '0').toUpperCase();
  }
  return result;
}

function registerPdfEmojiSequenceTextFont(pdf: PDFDocument, text: string) {
  const sequences = [...new Set(resumeTextUnits(text).filter(isEmojiSequence))];
  if (!sequences.length) return null;
  if (sequences.length > 240) throw new Error('pdf_emoji_sequence_limit_exceeded');
  const context = pdf.context;
  const emptyGlyph = context.register(context.stream(''));
  const mappings = sequences.map((sequence, index) => `<${(index + 1).toString(16).padStart(2, '0')}> <${utf16BeHex(sequence)}>`).join('\n');
  const toUnicode = context.register(context.stream(`/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /ResumeEmojiSequences def
/CMapType 2 def
1 begincodespacerange
<01> <F0>
endcodespacerange
${sequences.length} beginbfchar
${mappings}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`));
  const names = sequences.map((_, index) => `seq${index + 1}`);
  const charProcs = Object.fromEntries(names.map((name) => [name, emptyGlyph]));
  const font = context.register(context.obj({
    Type: 'Font',
    Subtype: 'Type3',
    FontBBox: [0, 0, 0, 0],
    FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
    CharProcs: charProcs,
    Encoding: { Type: 'Encoding', Differences: [1, ...names] },
    FirstChar: 1,
    LastChar: sequences.length,
    Widths: sequences.map(() => 0),
    Resources: {},
    ToUnicode: toUnicode,
  }));
  return {
    name: PDFName.of('ResumeEmojiSequences'),
    ref: font,
    codeBySequence: new Map(sequences.map((sequence, index) => [sequence, (index + 1).toString(16).padStart(2, '0')])),
  };
}

const MAX_RESUME_FONT_CHUNKS = 48;
const RESUME_FONT_FETCH_BATCH_SIZE = 6;

function resumeFontChunkKey(character: string): ResumeFontAssetKey {
  const codePoint = character.codePointAt(0)!;
  const emoji = isEmojiSequenceCharacter(character);
  const bucketSize = emoji ? 64 : 256;
  const bucketStart = Math.floor(codePoint / bucketSize) * bucketSize;
  const key = `${emoji ? 'emoji' : 'cjk'}-u${bucketStart.toString(16).padStart(5, '0')}` as const;
  if (!SUPPORTED_RESUME_FONT_CHUNKS.has(key)) {
    throw new Error(`pdf_font_unsupported_character:${codePoint.toString(16)}`);
  }
  return key;
}

function requiredResumeFontAssets(text: string, latinCodePoints: Set<number>): ResumeFontAssetKey[] {
  const keys = new Set<ResumeFontAssetKey>();
  for (const unit of resumeTextUnits(text)) {
    if (isEmojiSequence(unit)) {
      keys.add('emoji-sequences');
      continue;
    }
    for (const character of unit) {
      if (/\s/u.test(character) || isPdfFormatCharacter(character)) continue;
      const codePoint = character.codePointAt(0)!;
      if (!isEmojiSequenceCharacter(character) && latinCodePoints.has(codePoint)) continue;
      keys.add(resumeFontChunkKey(character));
    }
  }
  return [...keys];
}

function standardPdfFonts(family: ResumeFontFamily): { regular: StandardFonts; bold: StandardFonts } {
  if (family === 'serif') return { regular: StandardFonts.TimesRoman, bold: StandardFonts.TimesRomanBold };
  if (family === 'mono') return { regular: StandardFonts.Courier, bold: StandardFonts.CourierBold };
  return { regular: StandardFonts.Helvetica, bold: StandardFonts.HelveticaBold };
}

async function embedResumeFonts(pdf: PDFDocument, text: string, family: ResumeFontFamily, loader?: ResumeFontLoader): Promise<EmbeddedResumeFonts> {
  const standard = standardPdfFonts(family);
  const latin = await pdf.embedFont(standard.regular);
  const latinBold = await pdf.embedFont(standard.bold);
  const latinCodePoints = new Set(latin.getCharacterSet());
  const assetKeys = requiredResumeFontAssets(text, latinCodePoints);
  if (assetKeys.length > MAX_RESUME_FONT_CHUNKS) throw new Error('pdf_font_chunk_limit_exceeded');
  const fallbackByCodePoint = new Map<number, PDFFont>();
  let createEmojiFont: ((bytes: Uint8Array) => EmojiSequenceFont) | null = null;
  if (assetKeys.length) {
    const { default: fontkit } = await import('@pdf-lib/fontkit');
    pdf.registerFontkit(fontkit);
    createEmojiFont = (bytes) => fontkit.create(bytes) as EmojiSequenceFont;
  }
  let emojiSequences: EmojiSequenceFont | null = null;
  for (let batchStart = 0; batchStart < assetKeys.length; batchStart += RESUME_FONT_FETCH_BATCH_SIZE) {
    const batchKeys = assetKeys.slice(batchStart, batchStart + RESUME_FONT_FETCH_BATCH_SIZE);
    const compressedFonts = await Promise.all(batchKeys.map((key) => loadCompressedResumeFont(key, loader)));
    for (let index = 0; index < compressedFonts.length; index += 1) {
      const compressedFont = compressedFonts[index];
      if (batchKeys[index] === 'emoji-sequences') {
        if (!createEmojiFont) throw new Error('pdf_fontkit_missing');
        emojiSequences = createEmojiFont(gunzipSync(compressedFont));
        continue;
      }
      const font = await pdf.embedFont(gunzipSync(compressedFont), { subset: true });
      for (const codePoint of font.getCharacterSet()) fallbackByCodePoint.set(codePoint, font);
    }
  }
  return { latin, latinBold, latinCodePoints, fallbackByCodePoint, emojiSequences };
}

function fontForTextUnit(character: string, fonts: EmbeddedResumeFonts, bold = false): PDFFont {
  const codePoint = character.codePointAt(0)!;
  const fallback = fonts.fallbackByCodePoint.get(codePoint);
  if (isEmojiSequenceCharacter(character) && fallback) return fallback;
  if (fonts.latinCodePoints.has(codePoint)) return bold ? fonts.latinBold : fonts.latin;
  if (fallback) return fallback;
  throw new Error(`pdf_font_unsupported_character:${codePoint.toString(16)}`);
}

function emojiSequenceWidth(value: string, size: number, fonts: EmbeddedResumeFonts): number {
  if (!fonts.emojiSequences) throw new Error('pdf_emoji_sequence_font_missing');
  const layout = fonts.emojiSequences.layout(value);
  return layout.positions.reduce((width, position, index) => width + (position.xAdvance || layout.glyphs[index].advanceWidth), 0) * size / fonts.emojiSequences.unitsPerEm;
}

function drawEmojiSequence(page: PDFPage, value: string, x: number, y: number, size: number, fonts: EmbeddedResumeFonts, color: ReturnType<typeof rgb>): number {
  if (!fonts.emojiSequences) throw new Error('pdf_emoji_sequence_font_missing');
  const layout = fonts.emojiSequences.layout(value);
  const scale = size / fonts.emojiSequences.unitsPerEm;
  let cursor = x;
  for (let index = 0; index < layout.glyphs.length; index += 1) {
    const glyph = layout.glyphs[index];
    const position = layout.positions[index];
    page.drawSvgPath(glyph.path.toSVG(), {
      x: cursor + position.xOffset * scale,
      y: y + position.yOffset * scale,
      scale,
      color,
    });
    cursor += (position.xAdvance || glyph.advanceWidth) * scale;
  }
  return cursor - x;
}

function textWidth(value: string, size: number, fonts: EmbeddedResumeFonts, bold = false): number {
  return resumeTextUnits(value).reduce((width, unit) => {
    if (isPdfFormatCharacter(unit)) return width;
    return width + (isEmojiSequence(unit) ? emojiSequenceWidth(unit, size, fonts) : fontForTextUnit(unit, fonts, bold).widthOfTextAtSize(unit, size));
  }, 0);
}

function wrapPdfLine(value: string, width: number, size: number, fonts: EmbeddedResumeFonts, bold = false): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const unit of resumeTextUnits(value)) {
    const next = current + unit;
    if (current && textWidth(next, size, fonts, bold) > width) {
      chunks.push(current);
      current = unit;
    } else {
      current = next;
    }
  }
  chunks.push(current || ' ');
  return chunks;
}

function decoratePdfPage(page: PDFPage, theme: ResumeTemplateTheme, firstPage: boolean): void {
  const accent = rgb(...theme.accent);
  if (theme.topBand && (!theme.headerBand || firstPage)) page.drawRectangle({ x: 0, y: RESUME_PAGE_SIZE.height - theme.topBand, width: RESUME_PAGE_SIZE.width, height: theme.topBand, color: accent });
  if (theme.leftRail) page.drawRectangle({ x: theme.margin - 14, y: 42, width: theme.leftRail, height: 708, color: accent, opacity: 0.85 });
  if (theme.rightRail) page.drawRectangle({ x: RESUME_PAGE_SIZE.width - theme.margin + 10, y: 42, width: theme.rightRail, height: 708, color: accent, opacity: 0.75 });
  if (theme.bottomBand) page.drawRectangle({ x: 0, y: 0, width: RESUME_PAGE_SIZE.width, height: theme.bottomBand, color: accent });
}

export async function buildPdf(text: string, template: ExportTemplate, fontLoader?: ResumeFontLoader): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setProducer('AI Career Test Resume Builder');
  pdf.setCreator('AI Career Test');
  pdf.setSubject(`ATS-friendly ${template} resume layout`);
  const theme = RESUME_TEMPLATE_THEMES[template];
  const fonts = await embedResumeFonts(pdf, text, theme.fontFamily, fontLoader);
  const formatFont = [...text].some(isPdfFormatCharacter) ? registerPdfFormatFont(pdf) : null;
  const emojiSequenceTextFont = registerPdfEmojiSequenceTextFont(pdf, text);
  const accent = rgb(...theme.accent);
  const bodyColor = rgb(...theme.body);
  let page = pdf.addPage([RESUME_PAGE_SIZE.width, RESUME_PAGE_SIZE.height]);
  if (formatFont) page.node.setFontDictionary(formatFont.name, formatFont.ref);
  if (emojiSequenceTextFont) page.node.setFontDictionary(emojiSequenceTextFont.name, emojiSequenceTextFont.ref);
  decoratePdfPage(page, theme, true);
  let y = theme.top;
  const structuredLines = parseResumeStructure(text);
  for (const [structuredIndex, structuredLine] of structuredLines.entries()) {
    const presentation = resumeLinePresentation(structuredLine.role, theme);
    const xOffset = resumeLineTemplateOffset(structuredLine, theme);
    const followingLines = structuredLines.slice(structuredIndex + 1);
    const nextNonBlankIndex = structuredLine.role === 'section-heading' || structuredLine.role === 'experience-heading'
      ? followingLines.findIndex((line) => line.role !== 'blank')
      : -1;
    const keepWithNextGap = nextNonBlankIndex >= 0
      ? followingLines.slice(0, nextNonBlankIndex + 1).reduce((total, line) => total + resumeLinePresentation(line.role, theme).gap, 0)
      : 0;
    const availableWidth = theme.width - xOffset;
    const bold = structuredLine.role === 'name' || structuredLine.role === 'section-heading' || structuredLine.role === 'experience-heading';
    const lines = wrapPdfLine(structuredLine.text || ' ', availableWidth, presentation.size, fonts, bold);
    const keepTogether = keepWithNextGap > 0;
    const blockGap = lines.length * presentation.gap + keepWithNextGap;
    if (keepTogether && y < theme.margin + blockGap) {
      page = pdf.addPage([RESUME_PAGE_SIZE.width, RESUME_PAGE_SIZE.height]);
      if (formatFont) page.node.setFontDictionary(formatFont.name, formatFont.ref);
      if (emojiSequenceTextFont) page.node.setFontDictionary(emojiSequenceTextFont.name, emojiSequenceTextFont.ref);
      decoratePdfPage(page, theme, false);
      y = theme.top;
    }
    for (const line of lines) {
      if (y < theme.margin + presentation.gap) {
        page = pdf.addPage([RESUME_PAGE_SIZE.width, RESUME_PAGE_SIZE.height]);
        if (formatFont) page.node.setFontDictionary(formatFont.name, formatFont.ref);
        if (emojiSequenceTextFont) page.node.setFontDictionary(emojiSequenceTextFont.name, emojiSequenceTextFont.ref);
        decoratePdfPage(page, theme, false);
        y = theme.top;
      }
      const heading = presentation.decoratedHeading;
      const lineSize = presentation.size;
      const focused = structuredLine.section === theme.focusSection && structuredLine.role !== 'section-heading' && structuredLine.role !== 'blank';
      const groupedSkills = theme.skillsTreatment === 'grouped' && structuredLine.section === 'skills' && structuredLine.role !== 'section-heading' && structuredLine.role !== 'blank';
      const projectStack = (theme.projectTreatment === 'stack' || theme.projectTreatment === 'portfolio') && structuredLine.section === 'projects' && structuredLine.role !== 'section-heading' && structuredLine.role !== 'blank';
      const metric = theme.resultTreatment === 'accent' && structuredLine.role === 'bullet' && /\d|%|\$|×|x\b/i.test(line);
      const timeline = theme.experienceTreatment === 'timeline' && structuredLine.section === 'experience' && structuredLine.role !== 'section-heading' && structuredLine.role !== 'blank';
      if (focused || groupedSkills || projectStack) page.drawRectangle({ x: theme.margin - 5, y: y - 3, width: theme.width + 10, height: lineSize + 7, color: accent, opacity: groupedSkills || projectStack ? 0.065 : 0.045 });
      if (timeline) {
        page.drawRectangle({ x: theme.margin + 2, y: y - 4, width: 1, height: lineSize + 8, color: accent, opacity: 0.45 });
        page.drawCircle({ x: theme.margin + 2.5, y: y + lineSize / 2 - 1, size: 2.2, color: accent });
      }
      if (metric) page.drawRectangle({ x: theme.margin - 7, y, width: 3, height: lineSize + 2, color: accent });
      if (projectStack) page.drawRectangle({ x: theme.margin - 5, y: y - 3, width: 3, height: lineSize + 7, color: accent, opacity: 0.8 });
      if (heading && theme.headingFill) page.drawRectangle({ x: theme.margin - 5, y: y - 4, width: theme.width + 10, height: lineSize + 10, color: accent, opacity: 0.09 });
      const centered = (heading && theme.headingAlign === 'center') || ((structuredLine.role === 'name' || structuredLine.role === 'contact') && theme.headerAlign === 'center');
      let x = centered
        ? theme.margin + Math.max(0, (theme.width - textWidth(line, lineSize, fonts, bold)) / 2)
        : theme.margin + xOffset;
      let run = '';
      let runFont: PDFFont | null = null;
      const invertedHeader = theme.headerInverted && (structuredLine.role === 'name' || structuredLine.role === 'contact') && y >= RESUME_PAGE_SIZE.height - (theme.topBand || 0);
      const lineColor = invertedHeader ? rgb(1, 1, 1) : presentation.accent ? accent : bodyColor;
      const flush = () => {
        if (!run || !runFont) return;
        page.drawText(run, { x, y, size: lineSize, font: runFont, color: lineColor });
        x += runFont.widthOfTextAtSize(run, lineSize);
        run = '';
      };
      for (const unit of resumeTextUnits(line)) {
        if (isEmojiSequence(unit)) {
          if (!emojiSequenceTextFont) throw new Error('pdf_emoji_sequence_text_font_missing');
          flush();
          runFont = null;
          const width = drawEmojiSequence(page, unit, x, y, lineSize, fonts, lineColor);
          page.pushOperators(
            beginText(),
            setFontAndSize(emojiSequenceTextFont.name, lineSize),
            moveText(x, y),
            showText(PDFHexString.of(emojiSequenceTextFont.codeBySequence.get(unit)!)),
            endText(),
          );
          x += width;
          continue;
        }
        if (isPdfFormatCharacter(unit)) {
          if (!formatFont) throw new Error('pdf_format_font_missing');
          flush();
          runFont = null;
          page.pushOperators(
            beginText(),
            setFontAndSize(formatFont.name, lineSize),
            moveText(x, y),
            showText(PDFHexString.of(pdfFormatCharacterCode(unit))),
            endText(),
          );
          continue;
        }
        const nextFont = fontForTextUnit(unit, fonts, bold);
        if (runFont && nextFont !== runFont) flush();
        runFont = nextFont;
        run += unit;
      }
      flush();
      if (heading && theme.headingMark) page.drawRectangle({ x: theme.margin - 10, y: y - 1, width: 4, height: lineSize + 2, color: accent });
      if (heading && theme.headingUnderline) page.drawRectangle({ x: theme.margin, y: y - 6, width: theme.headingUnderline, height: theme.sectionRule === 'hairline' ? 0.6 : theme.sectionRule === 'strong' ? 1.5 : 1.1, color: accent, opacity: theme.sectionRule === 'hairline' ? 0.55 : 0.82 });
      if (heading && theme.headingDoubleRule) {
        page.drawRectangle({ x: theme.margin, y: y - 6, width: theme.width, height: 0.8, color: accent, opacity: 0.7 });
        page.drawRectangle({ x: theme.margin, y: y - 9, width: theme.width, height: 0.5, color: accent, opacity: 0.45 });
      }
      if (heading && template === 'modern') page.drawRectangle({ x: theme.margin, y: y - 7, width: 52, height: 3, color: accent });
      if (heading && template === 'executive') page.drawRectangle({ x: theme.margin, y: y - 7, width: theme.width, height: 1, color: accent, opacity: 0.6 });
      y -= presentation.gap;
    }
  }
  return pdf.save({ useObjectStreams: false });
}
