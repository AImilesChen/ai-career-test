import { describe, expect, it } from 'vitest';
import { decodePDFRawStream, PDFDocument, PDFRawStream } from 'pdf-lib';
import { buildActionableEvidenceGaps, buildDiagnostic, buildDocx, buildPdf, extractDocxText, extractPdfText, mapEvidence, proposeTailoring, renderAcceptedVersion } from './resume-pipeline';
import { unzipSync, strFromU8 } from 'fflate';
import { testResumeFontLoader } from '../../test/helpers/resume-font-loader';
import { RESUME_TEMPLATE_THEMES } from '../resume-templates';

const resume = `Ada Lovelace\nada@example.com\nExperience\nSoftware Engineer — Analytical Engines\nBuilt reliable TypeScript services and reduced latency by 35%.\nEducation\nBSc Computer Science`;
const jd = `We need a software engineer with TypeScript, API, and leadership experience.`;

describe('deterministic private resume pipeline', () => {
  it('diagnoses structure and maps grounded evidence without inventing facts', () => {
    const diagnostic = buildDiagnostic(resume);
    expect(diagnostic.score).toBeGreaterThan(0);
    expect(diagnostic.sections).toContain('experience');
    const mapped = mapEvidence(resume, jd);
    expect(mapped.requirements.map((r) => r.term)).toContain('typescript');
    expect(mapped.evidence.some((e) => e.state === 'supported')).toBe(true);
  });

  it('only proposes source-preserving wording and applies accepted decisions', () => {
    const suggestions = proposeTailoring(resume, jd);
    expect(suggestions.length).toBeGreaterThan(0);
    for (const suggestion of suggestions) expect(resume).toContain(suggestion.sourceText);
    const version = renderAcceptedVersion(resume, suggestions.map((s, i) => ({ ...s, id: `s${i}`, decision: i === 0 ? 'accepted' : 'rejected' })));
    expect(version).toContain(suggestions[0].proposedText);
  });

  it('turns noisy missing keywords into at most three actionable requirement groups', () => {
    const gaps = buildActionableEvidenceGaps([
      'user', 'career', 'clear', 'ai-powered', 'business', 'communicate', 'define', 'deliver', 'discovery', 'engagement', 'identify',
    ].map((label, index) => ({ id: `req-${index}`, label, state: 'missing_evidence' as const })));
    expect(gaps.map((gap) => gap.label)).toEqual([
      'AI product definition and delivery',
      'User discovery and engagement',
      'Business communication and stakeholder outcomes',
    ]);
    expect(gaps).toHaveLength(3);
    expect(gaps.flatMap((gap) => [gap.label, gap.rationale]).join(' ')).not.toMatch(/evidence for [“\"]?(user|career|clear)[”\"]?/i);
    expect(gaps.every((gap) => gap.rationale.startsWith('If this reflects your experience'))).toBe(true);
  });

  it('recognizes standalone AI in a job description before building an AI gap', () => {
    const mapped = mapEvidence('Product manager who launched workflow tools.', 'Lead AI product discovery and delivery.');
    expect(mapped.requirements.map((requirement) => requirement.term)).toContain('ai');
    const missing = mapped.evidence.filter((item) => item.state === 'missing_evidence' || item.state === 'ambiguous').map((item) => ({
      id: item.requirementId,
      label: mapped.requirements.find((requirement) => requirement.id === item.requirementId)?.term || '',
      state: item.state as 'missing_evidence' | 'ambiguous',
    }));
    expect(buildActionableEvidenceGaps(missing).map((gap) => gap.label)).toContain('AI product definition and delivery');
  });

  it('does not invent an AI requirement from generic product delivery words', () => {
    const gaps = buildActionableEvidenceGaps(['product', 'launch', 'deliver'].map((label, index) => ({ id: `generic-${index}`, label, state: 'missing_evidence' as const })));
    expect(gaps.map((gap) => gap.label)).not.toContain('AI product definition and delivery');
    expect(gaps.every((gap) => !gap.label.startsWith('AI '))).toBe(true);
  });

  it('loads only the font families required by the resume text', async () => {
    const englishFonts: string[] = [];
    await buildPdf(resume, 'modern', async (key) => {
      englishFonts.push(key);
      return testResumeFontLoader(key);
    });
    expect(englishFonts).toEqual([]);

    const mixedFonts: string[] = [];
    await buildPdf(`${resume}\n中文经历 🚀`, 'modern', async (key) => {
      mixedFonts.push(key);
      return testResumeFontLoader(key);
    });
    expect(mixedFonts.some((key) => key.startsWith('cjk-u'))).toBe(true);
    expect(mixedFonts.some((key) => key.startsWith('emoji-u'))).toBe(true);
    expect(mixedFonts).not.toContain('latin');

    const emojiSequenceFonts: string[] = [];
    await buildPdf(`${resume}\nAvailable in 🇺🇸 · 1️⃣ · 👩‍💻`, 'modern', async (key) => {
      emojiSequenceFonts.push(key);
      return testResumeFontLoader(key);
    });
    expect(emojiSequenceFonts).toContain('emoji-sequences');
    expect(emojiSequenceFonts.some((key) => key.startsWith('cjk-u'))).toBe(false);

    const emojiSequenceText = 'Available in 🇺🇸 · 1️⃣ · 👩‍💻';
    const emojiSequencePdf = await buildPdf(emojiSequenceText, 'modern', testResumeFontLoader);
    const emojiSequencePdfForInspection = emojiSequencePdf.slice();
    const emojiSequenceExtracted = (await extractPdfText(emojiSequencePdf)).text;
    expect(emojiSequenceExtracted).toContain(emojiSequenceText);
    const parsedEmojiSequencePdf = await PDFDocument.load(emojiSequencePdfForInspection);
    const decodedStreams = parsedEmojiSequencePdf.context.enumerateIndirectObjects()
      .filter(([, object]) => object instanceof PDFRawStream)
      .map(([, stream]) => Buffer.from(decodePDFRawStream(stream as PDFRawStream).decode()).toString('latin1'));
    expect(decodedStreams.some((stream) => stream.includes('<01> <200D>'))).toBe(true);

    const skinToneFonts: string[] = [];
    await buildPdf(`${resume}\n👩🏽‍💻`, 'modern', async (key) => {
      skinToneFonts.push(key);
      return testResumeFontLoader(key);
    });
    expect(skinToneFonts).toContain('emoji-sequences');
    expect(skinToneFonts.some((key) => key.startsWith('cjk-u'))).toBe(false);
  });

  it('rejects unsupported Unicode before requesting a nonexistent font chunk', async () => {
    const requested: string[] = [];
    await expect(buildPdf(`${resume}\n\u{10ffff}`, 'modern', async (key) => {
      requested.push(key);
      return testResumeFontLoader(key);
    })).rejects.toThrow('pdf_font_unsupported_character:10ffff');
    expect(requested).toEqual([]);
  });

  it('renders an English resume with common punctuation without loading or parsing a custom font', async () => {
    const requested: string[] = [];
    const english = `Alex Chen\nProduct Manager — AI & SaaS\nBuilt customer-facing products; improved activation by 35%.\n“Strategy, execution, and results” • alex@example.com`;
    const pdf = await buildPdf(english, 'modern', async (key) => {
      requested.push(key);
      return testResumeFontLoader(key);
    });
    expect(requested).toEqual([]);
    expect((await extractPdfText(pdf)).text).toContain('Alex Chen');
  });

  it('uses the shared structure roles in the PDF without changing common heading text', async () => {
    const structured = `Alex Chen\nSeattle, WA | alex.chen@example.com\nPROFESSIONAL SUMMARY\nProduct engineer.\nCORE SKILLS\nTypeScript\nPROFESSIONAL EXPERIENCE\nSenior Engineer | Northstar Labs — Seattle, WA\nJan 2023 – Present\n• Shipped measurable outcomes.\nSELECTED PROJECTS\nAnalytics workspace`;
    const pdf = await buildPdf(structured, 'modern', testResumeFontLoader);
    const extracted = (await extractPdfText(pdf.slice())).text;
    expect(extracted).toContain('PROFESSIONAL SUMMARY');
    expect(extracted).toContain('CORE SKILLS');
    expect(extracted).toContain('PROFESSIONAL EXPERIENCE');
    expect(extracted).toContain('SELECTED PROJECTS');
    const parsed = await PDFDocument.load(pdf);
    const streams = parsed.context.enumerateIndirectObjects()
      .filter(([, object]) => object instanceof PDFRawStream)
      .map(([, stream]) => Buffer.from(decodePDFRawStream(stream as PDFRawStream).decode()).toString('latin1'))
      .join('\n');
    expect(streams).toContain(`${RESUME_TEMPLATE_THEMES.modern.nameSize} Tf`);
    expect(streams).toContain(`${RESUME_TEMPLATE_THEMES.modern.headingSize} Tf`);
  });

  it('subsets preprocessed CJK and emoji fonts without embedding multi-megabyte font programs', async () => {
    const mixedText = '指导跨职能团队交付中文与英文产品体验。 🏆';
    const pdf = await buildPdf(mixedText, 'modern', testResumeFontLoader);
    const pdfSize = pdf.byteLength;
    const parsed = await extractPdfText(pdf);

    expect(parsed.text).toContain(mixedText);
    expect(pdfSize).toBeLessThan(250_000);
  });

  it('creates honest PDF and DOCX files containing resume text', async () => {
    const pdf = await buildPdf(resume, 'classic', testResumeFontLoader);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    const docx = buildDocx(resume, 'minimal');
    expect(Array.from(docx.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const files = unzipSync(docx);
    expect(strFromU8(files['word/document.xml'])).toContain('Ada Lovelace');
    expect(strFromU8(files['word/styles.xml'])).toContain('ResumeSectionHeading');
    expect(extractDocxText(docx)).toContain('Software Engineer');
  });

  it('applies shared resume roles and genuine template styling to DOCX output', () => {
    const structured = `Alex Chen\nSeattle, WA | alex.chen@example.com\nPROFESSIONAL SUMMARY\nProduct engineer.\nPROFESSIONAL EXPERIENCE\nSenior Engineer | Northstar Labs — Seattle, WA\nJan 2023 – Present\n• Shipped measurable outcomes.`;
    const modernFiles = unzipSync(buildDocx(structured, 'modern'));
    const classicFiles = unzipSync(buildDocx(structured, 'classic'));
    const modernDocument = strFromU8(modernFiles['word/document.xml']);
    const modernStyles = strFromU8(modernFiles['word/styles.xml']);
    const classicStyles = strFromU8(classicFiles['word/styles.xml']);

    expect(modernDocument).toContain('<w:pStyle w:val="ResumeName"/>');
    expect(modernDocument).toContain('<w:pStyle w:val="ResumeContact"/>');
    expect(modernDocument).toContain('<w:pStyle w:val="ResumeSectionHeading"/>');
    expect(modernDocument).toContain('<w:pStyle w:val="ResumeExperienceHeading"/>');
    expect(modernDocument).toContain('<w:pStyle w:val="ResumeMetadata"/>');
    expect(modernDocument).toContain('<w:pStyle w:val="ResumeBullet"/>');
    expect(modernStyles).toContain('056157');
    expect(modernStyles).toMatch(/<w:pPr><w:keepNext\/><w:pBdr>[\s\S]*<\/w:pBdr><w:spacing[^>]*>/);
    expect(modernStyles).toMatch(/ResumeBullet[\s\S]*<w:pPr><w:spacing[^>]*\/><w:ind[^>]*\/>/);
    expect(modernStyles).not.toContain('<w:shd w:val="clear" w:color="auto" w:fill="056157"/>');
    expect(modernDocument).toContain('<w:pgBorders');
    expect(classicStyles).not.toBe(modernStyles);
  });

  it('renders every public template as a genuinely distinct DOCX preset beyond a template marker', () => {
    const templates = ['modern', 'classic', 'minimal', 'executive', 'tech', 'career-switcher', 'graduate', 'contemporary-clean', 'sales-impact', 'project-portfolio', 'academic-research', 'one-page-focus'] as const;
    const styleParts = templates.map((template) => {
      const files = unzipSync(buildDocx(resume, template));
      return strFromU8(files['word/styles.xml']);
    });
    expect(new Set(styleParts).size).toBe(templates.length);
  });

  it('renders every public template as a genuinely distinct PDF preset', async () => {
    const templates = ['modern', 'classic', 'minimal', 'executive', 'tech', 'career-switcher', 'graduate', 'contemporary-clean', 'sales-impact', 'project-portfolio', 'academic-research', 'one-page-focus'] as const;
    const outputs = await Promise.all(templates.map((template) => buildPdf(resume, template as never, testResumeFontLoader)));
    const signatures = outputs.map((bytes) => Buffer.from(bytes).toString('base64'));
    expect(new Set(signatures).size).toBe(templates.length);
  });
});
