export const RESUME_TEMPLATE_IDS = ['modern', 'classic', 'minimal', 'executive', 'tech', 'career-switcher', 'graduate', 'contemporary-clean', 'sales-impact', 'project-portfolio', 'academic-research', 'one-page-focus'] as const;

export type ResumeTemplate = (typeof RESUME_TEMPLATE_IDS)[number];
export type ResumeFontFamily = 'sans' | 'serif' | 'mono';
export type ResumeSectionRule = 'strong' | 'double' | 'hairline' | 'band' | 'short' | 'marker';

export type ResumeTemplateTheme = {
  accent: readonly [number, number, number];
  body: readonly [number, number, number];
  margin: number;
  width: number;
  size: number;
  lineHeight: number;
  headingSize: number;
  headingGap: number;
  top: number;
  nameSize: number;
  fontFamily: ResumeFontFamily;
  headerAlign: 'left' | 'center';
  sectionRule: ResumeSectionRule;
  readingOrder: 'single-column';
  density: 'open' | 'balanced' | 'compact';
  headingAlign?: 'left' | 'center';
  topBand?: number;
  leftRail?: number;
  rightRail?: number;
  bottomBand?: number;
  headingFill?: boolean;
  headingUnderline?: number;
  headingDoubleRule?: boolean;
  headingMark?: boolean;
  headerBand?: 'navy';
  headerInverted?: boolean;
  experienceTreatment?: 'standard' | 'timeline';
  summaryTreatment?: 'standard' | 'leadership' | 'transition';
  resultTreatment?: 'standard' | 'accent';
  skillsTreatment?: 'standard' | 'grouped';
  projectTreatment?: 'standard' | 'stack' | 'portfolio';
  focusSection?: 'summary' | 'skills' | 'experience' | 'projects' | 'education' | 'certifications';
};

export const RESUME_PAGE_SIZE = { width: 612, height: 792, label: 'US Letter' } as const;

const base = {
  readingOrder: 'single-column' as const,
  experienceTreatment: 'standard' as const,
  summaryTreatment: 'standard' as const,
  resultTreatment: 'standard' as const,
  skillsTreatment: 'standard' as const,
  projectTreatment: 'standard' as const,
};

export const RESUME_TEMPLATE_THEMES: Record<ResumeTemplate, ResumeTemplateTheme> = {
  modern: { ...base, accent: [0.02, 0.38, 0.34], body: [0.08, 0.12, 0.11], margin: 54, width: 504, size: 10.5, lineHeight: 15, headingSize: 13, headingGap: 21, top: 734, nameSize: 22, fontFamily: 'sans', headerAlign: 'left', sectionRule: 'strong', density: 'balanced', topBand: 7, headingUnderline: 504 },
  classic: { ...base, accent: [0.08, 0.08, 0.08], body: [0.08, 0.08, 0.08], margin: 62, width: 488, size: 10.8, lineHeight: 16, headingSize: 11.5, headingGap: 22, top: 726, nameSize: 21, fontFamily: 'serif', headerAlign: 'center', sectionRule: 'double', density: 'balanced', headingDoubleRule: true, experienceTreatment: 'timeline' },
  minimal: { ...base, accent: [0.47, 0.43, 0.39], body: [0.16, 0.18, 0.17], margin: 76, width: 460, size: 10.3, lineHeight: 18, headingSize: 10.5, headingGap: 24, top: 710, nameSize: 25, fontFamily: 'sans', headerAlign: 'left', sectionRule: 'hairline', density: 'open', headingUnderline: 460 },
  executive: { ...base, accent: [0.07, 0.16, 0.29], body: [0.07, 0.1, 0.14], margin: 58, width: 496, size: 10.7, lineHeight: 15.8, headingSize: 13, headingGap: 22, top: 738, nameSize: 23, fontFamily: 'serif', headerAlign: 'left', sectionRule: 'band', density: 'balanced', topBand: 96, headerBand: 'navy', headerInverted: true, headingFill: true, summaryTreatment: 'leadership', resultTreatment: 'accent', focusSection: 'summary' },
  tech: { ...base, accent: [0.08, 0.31, 0.65], body: [0.08, 0.11, 0.15], margin: 46, width: 520, size: 9.4, lineHeight: 12.8, headingSize: 11.2, headingGap: 16.5, top: 744, nameSize: 19, fontFamily: 'mono', headerAlign: 'left', sectionRule: 'marker', density: 'compact', leftRail: 4, headingMark: true, skillsTreatment: 'grouped', projectTreatment: 'stack', focusSection: 'skills' },
  'career-switcher': { ...base, accent: [0.39, 0.18, 0.38], body: [0.12, 0.09, 0.12], margin: 56, width: 500, size: 10.7, lineHeight: 16, headingSize: 12, headingGap: 22, top: 732, nameSize: 22, fontFamily: 'sans', headerAlign: 'left', sectionRule: 'band', density: 'balanced', headingFill: true, summaryTreatment: 'transition', focusSection: 'summary' },
  graduate: { ...base, accent: [0.12, 0.36, 0.24], body: [0.08, 0.13, 0.1], margin: 58, width: 496, size: 10.4, lineHeight: 16.4, headingSize: 11.5, headingGap: 21, top: 730, nameSize: 21, fontFamily: 'sans', headerAlign: 'left', sectionRule: 'marker', density: 'open', leftRail: 2, headingMark: true, focusSection: 'education' },
  'contemporary-clean': { ...base, accent: [0.27, 0.39, 0.42], body: [0.1, 0.15, 0.16], margin: 66, width: 480, size: 10.3, lineHeight: 16.5, headingSize: 11, headingGap: 22, top: 728, nameSize: 23, fontFamily: 'sans', headerAlign: 'left', sectionRule: 'short', density: 'open', topBand: 3, headingUnderline: 58 },
  'sales-impact': { ...base, accent: [0.48, 0.12, 0.2], body: [0.14, 0.08, 0.1], margin: 50, width: 512, size: 10.4, lineHeight: 14.7, headingSize: 12.4, headingGap: 21, top: 716, nameSize: 22, fontFamily: 'sans', headerAlign: 'left', sectionRule: 'band', density: 'balanced', topBand: 20, headingFill: true, headingUnderline: 512, resultTreatment: 'accent', focusSection: 'experience' },
  'project-portfolio': { ...base, accent: [0.26, 0.25, 0.58], body: [0.1, 0.1, 0.18], margin: 62, width: 486, size: 10.1, lineHeight: 15.2, headingSize: 11.6, headingGap: 20, top: 736, nameSize: 21, fontFamily: 'sans', headerAlign: 'left', sectionRule: 'marker', density: 'balanced', leftRail: 7, headingMark: true, projectTreatment: 'portfolio', focusSection: 'projects' },
  'academic-research': { ...base, accent: [0.16, 0.17, 0.19], body: [0.08, 0.08, 0.09], margin: 70, width: 472, size: 10.5, lineHeight: 16.2, headingSize: 11.2, headingGap: 22, top: 720, nameSize: 21, fontFamily: 'serif', headerAlign: 'center', sectionRule: 'double', density: 'open', headingAlign: 'center', headingDoubleRule: true, focusSection: 'education' },
  'one-page-focus': { ...base, accent: [0.2, 0.25, 0.27], body: [0.08, 0.1, 0.11], margin: 42, width: 528, size: 9.2, lineHeight: 12.4, headingSize: 10.4, headingGap: 16, top: 748, nameSize: 18, fontFamily: 'sans', headerAlign: 'left', sectionRule: 'short', density: 'compact', rightRail: 3, bottomBand: 5, headingUnderline: 34 },
};

export const RESUME_TEMPLATE_OPTIONS: ReadonlyArray<{ key: ResumeTemplate; name: string; detail: string }> = [
  { key: 'modern', name: 'Modern Professional', detail: 'Teal hierarchy · strong section rules' },
  { key: 'classic', name: 'Classic Business', detail: 'Centered serif header · chronology timeline' },
  { key: 'minimal', name: 'Minimal Elegant', detail: 'Large name · warm-gray hairlines · open space' },
  { key: 'executive', name: 'Executive', detail: 'Navy header · leadership and results emphasis' },
  { key: 'tech', name: 'Tech Compact', detail: 'Dense mono rhythm · grouped skills and projects' },
  { key: 'career-switcher', name: 'Career Switcher', detail: 'Transition summary panel · plum chapter bands' },
  { key: 'graduate', name: 'Graduate', detail: 'Education-forward · guided green markers' },
  { key: 'contemporary-clean', name: 'Contemporary Clean', detail: 'Airy header · short slate rules' },
  { key: 'sales-impact', name: 'Sales Impact', detail: 'Burgundy metric accents · results-first rhythm' },
  { key: 'project-portfolio', name: 'Project Portfolio', detail: 'Indigo project rail · portfolio blocks' },
  { key: 'academic-research', name: 'Academic Research', detail: 'Centered serif hierarchy · formal double rules' },
  { key: 'one-page-focus', name: 'Compact Focus', detail: 'High-density single page · graphite edge rule' },
];

export function resumeTemplateFontCss(template: ResumeTemplate): string {
  const family = RESUME_TEMPLATE_THEMES[template].fontFamily;
  return family === 'serif' ? "'Times New Roman', 'Noto Serif CJK SC', serif" : family === 'mono' ? "'Courier New', 'Noto Sans Mono CJK SC', monospace" : "Helvetica, Arial, 'Noto Sans CJK SC', sans-serif";
}

export function resumeTemplateWordFont(template: ResumeTemplate): string {
  const family = RESUME_TEMPLATE_THEMES[template].fontFamily;
  return family === 'serif' ? 'Times New Roman' : family === 'mono' ? 'Courier New' : 'Arial';
}

export function resumeTemplateVisualSignature(template: ResumeTemplate): string {
  const theme = RESUME_TEMPLATE_THEMES[template];
  return [theme.fontFamily, theme.headerAlign, theme.sectionRule, theme.nameSize, theme.density, theme.headerBand || '', theme.experienceTreatment, theme.summaryTreatment, theme.resultTreatment, theme.skillsTreatment, theme.projectTreatment, theme.focusSection || '', theme.topBand || 0, theme.leftRail || 0, theme.rightRail || 0, theme.bottomBand || 0].join('|');
}

export function isResumeTemplate(value: unknown): value is ResumeTemplate {
  return typeof value === 'string' && (RESUME_TEMPLATE_IDS as readonly string[]).includes(value);
}

export function normalizeResumeTemplate(value: unknown): ResumeTemplate {
  return isResumeTemplate(value) ? value : 'modern';
}
