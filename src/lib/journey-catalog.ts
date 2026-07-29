export type CatalogKind = 'career' | 'interview';

export function catalogLaunchDecision(kind: CatalogKind, entryCount: number, groupCount: number) {
  const minimumEntries = kind === 'career' ? 24 : 60;
  const minimumGroups = kind === 'career' ? 6 : 4;
  return { ready: entryCount >= minimumEntries && groupCount >= minimumGroups, minimumEntries, minimumGroups };
}

interface AvailabilityInput {
  status: 'draft' | 'published' | 'offline';
  reviewedAt: string | null;
  publishedAt: string | null;
  offlineAt: string | null;
  replacementSlug: string | null;
}

export function resolveCatalogAvailability(input: AvailabilityInput): { status: 200 | 301 | 410 | 503; location?: string } {
  if (input.status === 'offline' && input.offlineAt) return input.replacementSlug ? { status: 301, location: input.replacementSlug } : { status: 410 };
  if (input.status === 'published' && input.reviewedAt && input.publishedAt && !input.offlineAt) return { status: 200 };
  return { status: 503 };
}

export interface CatalogFilters {
  q: string;
  family: string;
  context: string;
  entry: string;
  career: string;
  competency: string;
  type: string;
  page: number;
}

function bounded(value: string | undefined, maximum: number): string {
  const clean = (value || '').trim();
  return clean.length <= maximum ? clean : '';
}

export function sanitizeCatalogFilters(input: Record<string, string | undefined>): CatalogFilters {
  const query = bounded(input.q, 100);
  const page = Number(input.page);
  return {
    q: query,
    family: bounded(input.family || input.group, 80),
    context: bounded(input.context, 80),
    entry: bounded(input.entry, 80),
    career: bounded(input.career, 80),
    competency: bounded(input.competency, 80),
    type: bounded(input.type || (input.group && !input.family ? input.group : undefined), 80),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}
