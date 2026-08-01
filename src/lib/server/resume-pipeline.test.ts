import { describe, expect, it } from 'vitest';
import { buildDiagnostic, buildDocx, buildPdf, extractDocxText, mapEvidence, proposeTailoring, renderAcceptedVersion } from './resume-pipeline';
import { unzipSync, strFromU8 } from 'fflate';
import { testResumeFontLoader } from '../../test/helpers/resume-font-loader';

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

  it('creates honest PDF and DOCX files containing resume text', async () => {
    const pdf = await buildPdf(resume, 'classic', testResumeFontLoader);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    const docx = buildDocx(resume, 'minimal');
    expect(Array.from(docx.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const files = unzipSync(docx);
    expect(strFromU8(files['word/document.xml'])).toContain('Ada Lovelace');
    expect(extractDocxText(docx)).toContain('Software Engineer');
  });

  it('renders every public template as a genuinely distinct PDF preset', async () => {
    const templates = ['modern', 'classic', 'minimal', 'executive', 'tech', 'career-switcher', 'graduate', 'contemporary-clean', 'sales-impact', 'project-portfolio', 'academic-research', 'one-page-focus'] as const;
    const outputs = await Promise.all(templates.map((template) => buildPdf(resume, template as never, testResumeFontLoader)));
    const signatures = outputs.map((bytes) => Buffer.from(bytes).toString('base64'));
    expect(new Set(signatures).size).toBe(templates.length);
  });
});
