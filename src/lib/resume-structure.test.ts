import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildResumePreviewPages } from './resume-preview';
import { parseResumeStructure } from './resume-structure';

const sample = [
  'Alex Chen',
  'Seattle, WA | (206) 555-0147 | alex.chen@example.com | linkedin.com/in/alexchen',
  'PROFESSIONAL SUMMARY',
  'Product-oriented software engineer.',
  'CORE SKILLS',
  'TypeScript, React, Node.js',
  'PROFESSIONAL EXPERIENCE',
  'Senior Software Engineer | Northstar Labs — Seattle, WA',
  'Jan 2023 – Present',
  '• Led development of a self-service analytics workspace.',
  'SELECTED PROJECTS',
  'Platform modernization',
  'EDUCATION',
  'B.S. Computer Science',
  'CERTIFICATIONS',
  'AWS Certified Developer',
].join('\n');

describe('shared resume structure recognition', () => {
  it('preserves text while recognizing the common resume line roles', () => {
    const lines = parseResumeStructure(sample);
    expect(lines.map(({ text }) => text)).toEqual(sample.split('\n'));
    expect(lines.map(({ role }) => role)).toEqual([
      'name',
      'contact',
      'section-heading',
      'body',
      'section-heading',
      'body',
      'section-heading',
      'experience-heading',
      'metadata',
      'bullet',
      'section-heading',
      'body',
      'section-heading',
      'body',
      'section-heading',
      'body',
    ]);
    expect(lines[0].semantics).toEqual(['name']);
    expect(lines[1].semantics).toEqual(['contact', 'location']);
    expect(lines[7].semantics).toEqual(['position', 'company', 'location']);
    expect(lines[8].semantics).toEqual(['date']);
  });

  it.each([
    ['Professional Summary', 'summary'], ['Summary', 'summary'], ['Profile', 'summary'], ['Career Objective', 'summary'],
    ['Core Skills', 'skills'], ['Skills', 'skills'], ['Technical Skills', 'skills'], ['Qualifications', 'skills'],
    ['Professional Experience', 'experience'], ['Work Experience', 'experience'], ['Experience', 'experience'], ['Employment History', 'experience'],
    ['Selected Projects', 'projects'], ['Projects', 'projects'],
    ['Education', 'education'], ['Academic Background', 'education'],
    ['Certifications', 'certifications'], ['Licenses & Certifications', 'certifications'],
  ])('recognizes %s as the %s section without rewriting it', (label, section) => {
    const [line] = parseResumeStructure(label);
    expect(line).toMatchObject({ text: label, role: 'section-heading', section });
  });

  it('recognizes a contact-first import and a combined dated experience heading', () => {
    const lines = parseResumeStructure('alex@example.com\nAlex Chen\nProfessional Experience\nSenior Engineer | Acme Corp | Jan 2023 – Present');
    expect(lines[0]).toMatchObject({ role: 'contact', semantics: ['contact'] });
    expect(lines[1]).toMatchObject({ role: 'name', semantics: ['name'] });
    expect(lines[3]).toMatchObject({ role: 'experience-heading', semantics: ['position', 'company', 'date'] });
  });

  it('preserves line whitespace in the rendered preview', () => {
    const lines = buildResumePreviewPages('Alex Chen\nSummary\n  Kept wording with trailing spaces  ', 'modern').flat();
    expect(lines.find((line) => line.text.includes('Kept wording'))?.text).toBe('  Kept wording with trailing spaces  ');
  });

  it('carries the shared semantic roles into the live preview layout', () => {
    const lines = buildResumePreviewPages(sample, 'modern').flat();
    expect(lines.find((line) => line.text === 'Alex Chen')?.role).toBe('name');
    expect(lines.find((line) => line.text === 'PROFESSIONAL SUMMARY')?.role).toBe('section-heading');
    expect(lines.find((line) => line.text.startsWith('Senior Software Engineer'))?.role).toBe('experience-heading');
    expect(lines.find((line) => line.text.startsWith('•'))?.role).toBe('bullet');
  });

  it('keeps a section heading with its first content line at every page boundary', () => {
    for (let prefixCount = 20; prefixCount <= 70; prefixCount += 1) {
      const prefix = Array.from({ length: prefixCount }, (_, index) => `Evidence line ${index + 1}`).join('\n');
      const pages = buildResumePreviewPages(`Alex Chen\nSUMMARY\n${prefix}\nPROFESSIONAL EXPERIENCE\nSenior Engineer | Northstar Labs`, 'modern');
      const headingPage = pages.findIndex((page) => page.some((line) => line.text === 'PROFESSIONAL EXPERIENCE'));
      const contentPage = pages.findIndex((page) => page.some((line) => line.text === 'Senior Engineer | Northstar Labs'));
      expect(contentPage).toBe(headingPage);
    }
  });

  it('keeps a wrapped experience heading and its metadata together at page boundaries', () => {
    const longHeading = `Principal Platform Engineering Lead | ${'Northstar Global Systems '.repeat(18)}— Seattle, WA`;
    for (let prefixCount = 20; prefixCount <= 70; prefixCount += 1) {
      const prefix = Array.from({ length: prefixCount }, (_, index) => `Evidence line ${index + 1}`).join('\n');
      const pages = buildResumePreviewPages(`Alex Chen\nSUMMARY\n${prefix}\nPROFESSIONAL EXPERIENCE\n${longHeading}\n\nJan 2023 – Present`, 'modern');
      const headingPages = pages.flatMap((page, pageIndex) => page.filter((line) => line.role === 'experience-heading').map(() => pageIndex));
      const metadataPage = pages.findIndex((page) => page.some((line) => line.text === 'Jan 2023 – Present'));
      expect(new Set(headingPages).size).toBe(1);
      expect(headingPages[0]).toBe(metadataPage);
    }
  });

  it('requires both the live preview and PDF renderer to consume the same parser', () => {
    const preview = readFileSync('src/lib/resume-preview.ts', 'utf8');
    const pdf = readFileSync('src/lib/server/resume-pipeline.ts', 'utf8');
    expect(preview).toContain('parseResumeStructure');
    expect(pdf).toContain('parseResumeStructure');
    expect(preview).not.toContain('headingPattern');
    expect(pdf).not.toContain('/^(summary|experience|education|skills|projects|certifications)$/i');
  });
});
