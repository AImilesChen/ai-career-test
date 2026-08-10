export const RESUME_TEMPLATE_IDS = ['modern', 'classic', 'minimal', 'executive', 'tech', 'career-switcher', 'graduate', 'contemporary-clean', 'sales-impact', 'project-portfolio', 'academic-research', 'one-page-focus'] as const;

export type ResumeTemplate = (typeof RESUME_TEMPLATE_IDS)[number];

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
