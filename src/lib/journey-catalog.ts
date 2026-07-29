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

type CatalogRecord = Record<string, unknown>;
const PLACEHOLDER = /\b(?:tbd|todo|placeholder|coming soon|lorem ipsum|sample content)\b/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T.*)?$/;

function text(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function textArray(value: unknown): string[] { return Array.isArray(value) ? value.map(text).filter(Boolean) : []; }
function objectArray(value: unknown): CatalogRecord[] {
  return Array.isArray(value) ? value.filter((item): item is CatalogRecord => Boolean(item) && typeof item === 'object' && !Array.isArray(item)) : [];
}
function field(record: CatalogRecord, camel: string, snake: string): unknown { return record[camel] ?? record[snake]; }
function completeSource(source: CatalogRecord): boolean {
  const url = text(source.url ?? source.source_url);
  return /^https:\/\/[^\s]+$/i.test(url)
    && Boolean(text(source.title ?? source.source_title))
    && Boolean(text(source.license))
    && ISO_DATE.test(text(source.date ?? source.source_date))
    && Boolean(text(source.region))
    && !PLACEHOLDER.test([source.title, source.license, source.region].map(text).join(' '));
}
function matchingReview(review: CatalogRecord, version: number): boolean {
  return text(review.decision) === 'approved'
    && Boolean(text(review.reviewerId ?? review.reviewer_id))
    && ISO_DATE.test(text(review.reviewedAt ?? review.reviewed_at))
    && Number(review.version) === version;
}

export function validateCatalogImport(kind: CatalogKind, records: unknown[]): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const slugs = new Set<string>();
  records.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`record ${index + 1}: entry must be an object`);
      return;
    }
    const record = raw as CatalogRecord;
    const prefix = `record ${index + 1}`;
    const slug = text(record.slug);
    const title = text(record.title);
    const version = Number(record.version);
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) errors.push(`${prefix}: invalid slug`);
    if (slugs.has(slug)) errors.push(`${prefix}: duplicate slug`);
    slugs.add(slug);
    if (!title || PLACEHOLDER.test(title)) errors.push(`${prefix}: title is missing or placeholder`);
    if (text(record.status) !== 'published') errors.push(`${prefix}: status must be published`);
    if (!Number.isSafeInteger(version) || version < 1) errors.push(`${prefix}: version must be a positive integer`);
    if (!ISO_DATE.test(text(field(record, 'reviewedAt', 'reviewed_at')))) errors.push(`${prefix}: reviewed date is required`);
    if (!ISO_DATE.test(text(field(record, 'publishedAt', 'published_at')))) errors.push(`${prefix}: published date is required`);
    const sources = objectArray(record.sources);
    if (!sources.length || sources.some((source) => !completeSource(source))) errors.push(`${prefix}: complete HTTPS source, license, date, and region are required`);
    if (!objectArray(record.reviews).some((review) => matchingReview(review, version))) errors.push(`${prefix}: approved matching-version review is required`);
    if (kind === 'career') {
      const serialized = JSON.stringify(record.content ?? '');
      if (!text(record.family) || !text(record.summary) || !record.content || typeof record.content !== 'object' || Array.isArray(record.content) || serialized === '{}' || PLACEHOLDER.test(`${text(record.summary)} ${serialized}`)) {
        errors.push(`${prefix}: complete non-placeholder career family, summary, and content are required`);
      }
    } else {
      const requiredText = [record.intent, record.structure].map(text);
      if (!['behavioral', 'situational', 'role-specific', 'self-check'].includes(text(field(record, 'interviewType', 'interview_type')))
        || !textArray(field(record, 'careerTags', 'career_tags')).length
        || !textArray(field(record, 'competencyTags', 'competency_tags')).length
        || requiredText.some((value) => !value || PLACEHOLDER.test(value))
        || !textArray(field(record, 'evidencePrompts', 'evidence_prompts')).length
        || !textArray(record.pitfalls).length) {
        errors.push(`${prefix}: complete interview type, tags, intent, structure, prompts, and pitfalls are required`);
      }
    }
  });
  return { valid: errors.length === 0, errors };
}

export function buildCatalogSitemapPaths(kind: CatalogKind, enabled: boolean, launch: { ready: boolean }, slugs: string[]): string[] {
  if (!enabled || !launch.ready) return [];
  const base = kind === 'career' ? '/careers' : '/interview-prep';
  return [base, ...slugs.filter((slug) => /^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)).map((slug) => `${base}/${slug}`)];
}
