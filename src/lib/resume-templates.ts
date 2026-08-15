export const RESUME_TEMPLATE_IDS = ['modern', 'classic', 'minimal', 'executive', 'tech', 'career-switcher', 'graduate', 'contemporary-clean', 'sales-impact', 'project-portfolio', 'academic-research', 'one-page-focus'] as const;

export type ResumeTemplate = (typeof RESUME_TEMPLATE_IDS)[number];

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
  headingAlign?: 'left' | 'center';
  topBand?: number;
  leftRail?: number;
  rightRail?: number;
  bottomBand?: number;
  headingFill?: boolean;
  headingUnderline?: number;
  headingDoubleRule?: boolean;
  headingMark?: boolean;
};

export const RESUME_PAGE_SIZE = { width: 612, height: 792, label: 'US Letter' } as const;

export const RESUME_TEMPLATE_THEMES: Record<ResumeTemplate, ResumeTemplateTheme> = {
  modern: { accent: [0.02, 0.38, 0.34], body: [0.08, 0.12, 0.11], margin: 54, width: 504, size: 10.5, lineHeight: 15, headingSize: 12, headingGap: 20, top: 734, topBand: 7 },
  classic: { accent: [0.1, 0.12, 0.11], body: [0.08, 0.08, 0.08], margin: 62, width: 488, size: 10.8, lineHeight: 16, headingSize: 11.5, headingGap: 21, top: 726, headingAlign: 'center' },
  minimal: { accent: [0.38, 0.43, 0.41], body: [0.16, 0.18, 0.17], margin: 72, width: 468, size: 10.2, lineHeight: 17, headingSize: 10.5, headingGap: 22, top: 716 },
  executive: { accent: [0.12, 0.23, 0.36], body: [0.07, 0.1, 0.14], margin: 58, width: 496, size: 10.7, lineHeight: 15.8, headingSize: 13, headingGap: 22, top: 710, topBand: 28 },
  tech: { accent: [0.08, 0.31, 0.65], body: [0.08, 0.11, 0.15], margin: 46, width: 520, size: 9.6, lineHeight: 13.2, headingSize: 11, headingGap: 17, top: 742, leftRail: 4 },
  'career-switcher': { accent: [0.39, 0.18, 0.38], body: [0.12, 0.09, 0.12], margin: 56, width: 500, size: 10.7, lineHeight: 16, headingSize: 12, headingGap: 22, top: 732, headingFill: true },
  graduate: { accent: [0.12, 0.36, 0.24], body: [0.08, 0.13, 0.1], margin: 58, width: 496, size: 10.4, lineHeight: 16.4, headingSize: 11.5, headingGap: 21, top: 730, leftRail: 2 },
  'contemporary-clean': { accent: [0.27, 0.39, 0.42], body: [0.1, 0.15, 0.16], margin: 66, width: 480, size: 10.3, lineHeight: 16.5, headingSize: 11, headingGap: 22, top: 728, topBand: 3, headingUnderline: 58 },
  'sales-impact': { accent: [0.48, 0.12, 0.2], body: [0.14, 0.08, 0.1], margin: 50, width: 512, size: 10.4, lineHeight: 14.7, headingSize: 12.4, headingGap: 21, top: 716, topBand: 20, headingFill: true, headingUnderline: 512 },
  'project-portfolio': { accent: [0.26, 0.25, 0.58], body: [0.1, 0.1, 0.18], margin: 62, width: 486, size: 10.1, lineHeight: 15.2, headingSize: 11.6, headingGap: 20, top: 736, leftRail: 7, headingMark: true },
  'academic-research': { accent: [0.16, 0.17, 0.19], body: [0.08, 0.08, 0.09], margin: 70, width: 472, size: 10.5, lineHeight: 16.2, headingSize: 11.2, headingGap: 22, top: 720, headingAlign: 'center', headingDoubleRule: true },
  'one-page-focus': { accent: [0.2, 0.25, 0.27], body: [0.08, 0.1, 0.11], margin: 42, width: 528, size: 9.2, lineHeight: 12.4, headingSize: 10.4, headingGap: 16, top: 748, rightRail: 3, bottomBand: 5, headingUnderline: 34 },
};

export const RESUME_TEMPLATE_OPTIONS: ReadonlyArray<{ key: ResumeTemplate; name: string; detail: string; icon: string }> = [
  { key: 'modern', name: 'Modern Professional', detail: 'Balanced hierarchy · teal accent', icon: '▥' },
  { key: 'classic', name: 'Classic Business', detail: 'Traditional chronology · monochrome', icon: '▤' },
  { key: 'minimal', name: 'Minimal Elegant', detail: 'Open spacing · content first', icon: '≡' },
  { key: 'executive', name: 'Executive', detail: 'Leadership emphasis · navy accent', icon: '◆' },
  { key: 'tech', name: 'Tech Compact', detail: 'Dense evidence · engineering focus', icon: '⌘' },
  { key: 'career-switcher', name: 'Career Switcher', detail: 'Plum accent · summary-friendly spacing', icon: '↗' },
  { key: 'graduate', name: 'Graduate', detail: 'Forest accent · guided spacing', icon: '◇' },
  { key: 'contemporary-clean', name: 'Contemporary Clean', detail: 'Open modern hierarchy · universal fit', icon: '◫' },
  { key: 'sales-impact', name: 'Sales Impact', detail: 'Burgundy band · metrics-friendly rhythm', icon: '↗' },
  { key: 'project-portfolio', name: 'Project Portfolio', detail: 'Indigo rail · project-friendly spacing', icon: '▦' },
  { key: 'academic-research', name: 'Academic Research', detail: 'Formal spacing · conservative accent', icon: '§' },
  { key: 'one-page-focus', name: 'Compact Focus', detail: 'High-density styling · compact spacing', icon: '▧' },
];

export function isResumeTemplate(value: unknown): value is ResumeTemplate {
  return typeof value === 'string' && (RESUME_TEMPLATE_IDS as readonly string[]).includes(value);
}

export function normalizeResumeTemplate(value: unknown): ResumeTemplate {
  return isResumeTemplate(value) ? value : 'modern';
}
