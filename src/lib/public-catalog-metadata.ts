export type PublicCatalogKind = 'career' | 'interview';

const TITLE_MAX_LENGTH = 65;

export function publicCatalogTitle(name: string, kind: PublicCatalogKind): string {
  const suffix = kind === 'career'
    ? ' Career Guide — Tasks, Skills & Entry'
    : ' Interview Guide — Intent & Evidence';
  const normalized = name.replace(/\s+/g, ' ').trim();
  const maxNameLength = TITLE_MAX_LENGTH - suffix.length;
  const clipped = normalized.length > maxNameLength
    ? `${normalized.slice(0, Math.max(1, maxNameLength - 1)).trimEnd()}…`
    : normalized;
  return `${clipped}${suffix}`;
}
