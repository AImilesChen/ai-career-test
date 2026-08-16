import type { ResumeTemplateTheme } from './resume-templates';

export type ResumeSection = 'summary' | 'skills' | 'experience' | 'projects' | 'education' | 'certifications';
export type ResumeLineRole = 'name' | 'contact' | 'section-heading' | 'experience-heading' | 'metadata' | 'bullet' | 'body' | 'blank';

export type ResumeLineSemantic = 'name' | 'contact' | 'position' | 'company' | 'location' | 'date';

export type StructuredResumeLine = {
  text: string;
  role: ResumeLineRole;
  section: ResumeSection | null;
  semantics: ResumeLineSemantic[];
};

export type ResumeLinePresentation = {
  size: number;
  gap: number;
  xOffset: number;
  accent: boolean;
  decoratedHeading: boolean;
};

const sectionAliases: ReadonlyArray<[ResumeSection, RegExp]> = [
  ['summary', /^(?:professional\s+summary|summary|profile|career\s+objective)$/i],
  ['skills', /^(?:core\s+skills|skills|technical\s+skills|qualifications)$/i],
  ['experience', /^(?:professional\s+experience|work\s+experience|experience|employment\s+history)$/i],
  ['projects', /^(?:selected\s+projects|projects)$/i],
  ['education', /^(?:education|academic\s+background)$/i],
  ['certifications', /^(?:certifications|licenses\s*(?:&|and)\s*certifications)$/i],
];

const contactPattern = /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:https?:\/\/|www\.|linkedin\.com\/)|(?:\+?\d[\d().\s-]{7,}\d))/i;
const datePattern = /(?:\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b\s+\d{4}|\b(?:19|20)\d{2}\b|\b(?:present|current)\b)/i;
const locationPattern = /(?:\bremote\b|\b[A-Z][A-Za-z.' -]+,\s*[A-Z]{2}\b|\b[A-Z][A-Za-z.' -]+,\s*[A-Z][A-Za-z.' -]+\b)/;
const bulletPattern = /^\s*(?:[•●▪◦‣⁃*-]|\d+[.)])\s+/;
const experienceHeadingPattern = /(?:\s[|｜]\s|\s(?:—|–)\s|\s+at\s+)/i;

function sectionFor(value: string): ResumeSection | undefined {
  const normalized = value.trim().replace(/[:：]\s*$/, '').replace(/\s+/g, ' ');
  return sectionAliases.find(([, pattern]) => pattern.test(normalized))?.[0];
}

function semanticsFor(role: ResumeLineRole, text: string): ResumeLineSemantic[] {
  if (role === 'name') return ['name'];
  if (role === 'contact') return ['contact', ...(locationPattern.test(text) ? ['location' as const] : [])];
  if (role === 'experience-heading') return ['position', 'company', ...(locationPattern.test(text) ? ['location' as const] : []), ...(datePattern.test(text) ? ['date' as const] : [])];
  if (role === 'metadata') return [...(locationPattern.test(text) ? ['location' as const] : []), ...(datePattern.test(text) ? ['date' as const] : [])];
  return [];
}

export function parseResumeStructure(text: string): StructuredResumeLine[] {
  let currentSection: ResumeSection | undefined;
  let seenName = false;
  let seenSection = false;

  return text.split('\n').map((textLine) => {
    const trimmed = textLine.trim();
    const result = (role: ResumeLineRole, section = currentSection): StructuredResumeLine => ({
      text: textLine,
      role,
      section: section ?? null,
      semantics: semanticsFor(role, trimmed),
    });
    if (!trimmed) return result('blank');

    const section = sectionFor(trimmed);
    if (section) {
      currentSection = section;
      seenSection = true;
      return result('section-heading', section);
    }

    if (!seenSection && contactPattern.test(trimmed)) return result('contact', undefined);
    if (!seenName && !seenSection) {
      seenName = true;
      return result('name', undefined);
    }

    if (bulletPattern.test(textLine)) return result('bullet');
    const hasCompanySeparator = /\s[|｜]\s|\s+at\s+/i.test(trimmed);
    if (currentSection === 'experience' && experienceHeadingPattern.test(trimmed) && (!datePattern.test(trimmed) || hasCompanySeparator)) return result('experience-heading');
    if (currentSection === 'experience' && datePattern.test(trimmed)) return result('metadata');
    if (currentSection === 'experience' && locationPattern.test(trimmed)) return result('metadata');
    return result('body');
  });
}

export function resumeLinePresentation(role: ResumeLineRole, theme: ResumeTemplateTheme): ResumeLinePresentation {
  if (role === 'name') return { size: theme.nameSize, gap: Math.max(theme.lineHeight + 5, theme.nameSize * 0.92), xOffset: 0, accent: true, decoratedHeading: false };
  if (role === 'contact') return { size: Math.max(8.5, theme.size - 0.7), gap: theme.lineHeight + 2, xOffset: 0, accent: false, decoratedHeading: false };
  if (role === 'section-heading') return { size: theme.headingSize, gap: theme.headingGap, xOffset: 0, accent: true, decoratedHeading: true };
  if (role === 'experience-heading') return { size: theme.size + 0.6, gap: theme.lineHeight, xOffset: 0, accent: false, decoratedHeading: false };
  if (role === 'metadata') return { size: Math.max(8.5, theme.size - 0.4), gap: theme.lineHeight, xOffset: 0, accent: false, decoratedHeading: false };
  if (role === 'bullet') return { size: theme.size, gap: theme.lineHeight, xOffset: 8, accent: false, decoratedHeading: false };
  if (role === 'blank') return { size: theme.size, gap: theme.lineHeight * 0.55, xOffset: 0, accent: false, decoratedHeading: false };
  return { size: theme.size, gap: theme.lineHeight, xOffset: 0, accent: false, decoratedHeading: false };
}

export function resumeLineTemplateOffset(line: Pick<StructuredResumeLine, 'role' | 'section'>, theme: ResumeTemplateTheme): number {
  const baseOffset = resumeLinePresentation(line.role, theme).xOffset;
  if (theme.experienceTreatment === 'timeline' && line.section === 'experience' && line.role !== 'section-heading' && line.role !== 'blank') {
    return Math.max(16, baseOffset);
  }
  return baseOffset;
}
