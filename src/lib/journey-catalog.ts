export type CatalogKind = 'career' | 'interview';

export const CATALOG_PAGE_SIZE = 24;
/**
 * Public catalogs are intentionally capped at 1,000 pages (24,000 records).
 * This is well above the launch corpora while bounding every SQLite OFFSET to
 * 23,976, preventing attacker-controlled safe integers from becoming huge scans.
 */
export const CATALOG_MAX_PAGE = 1_000;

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
  const rawPage = input.page;
  const page = rawPage && /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : 1;
  return {
    q: query,
    family: bounded(input.family || input.group, 80),
    context: bounded(input.context, 80),
    entry: bounded(input.entry, 80),
    career: bounded(input.career, 80),
    competency: bounded(input.competency, 80),
    type: bounded(input.type || (input.group && !input.family ? input.group : undefined), 80),
    page: Number.isSafeInteger(page) && page <= CATALOG_MAX_PAGE ? page : 1,
  };
}

type CatalogRecord = Record<string, unknown>;
const PLACEHOLDER = /(?:tbd|todo|placeholder|coming soon|lorem ipsum|sample content)/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const PUBLIC_HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

function validIsoDate(value: unknown): boolean {
  const candidate = text(value);
  if (ISO_DATE.test(candidate)) {
    const parsed = new Date(`${candidate}T00:00:00Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === candidate;
  }
  if (!ISO_UTC_TIMESTAMP.test(candidate)) return false;
  const parsed = new Date(candidate);
  const normalized = candidate.includes('.') ? candidate : candidate.replace(/Z$/, '.000Z');
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString() === normalized;
}

export function validHttpsUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value !== value.trim()) return false;
  const candidate = value;
  if (PLACEHOLDER.test(candidate)) return false;
  try {
    const parsed = new URL(candidate);
    const authority = candidate.slice('https://'.length).split(/[/?#]/, 1)[0];
    return parsed.protocol === 'https:' && PUBLIC_HOSTNAME.test(authority)
      && PUBLIC_HOSTNAME.test(parsed.hostname)
      && !parsed.username && !parsed.password && !parsed.port
      && !/[\s\u0000-\u001f\u007f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/.test(candidate);
  } catch { return false; }
}

function text(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function completeTextArray(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0
    && value.every((item) => typeof item === 'string' && Boolean(item.trim()) && !PLACEHOLDER.test(item));
}
function field(record: CatalogRecord, camel: string, snake: string): unknown { return record[camel] ?? record[snake]; }
export function completeCatalogSource(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const source = value as CatalogRecord;
  const url = source.url ?? source.source_url;
  return validHttpsUrl(url)
    && Boolean(text(source.title ?? source.source_title))
    && Boolean(text(source.license))
    && validIsoDate(source.date ?? source.source_date)
    && Boolean(text(source.region))
    && !PLACEHOLDER.test([url, source.title, source.license, source.region].map(text).join(' '));
}
export function matchingCatalogReview(value: unknown, version: number): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const review = value as CatalogRecord;
  const reviewer = text(review.reviewerId ?? review.reviewer_id);
  return text(review.decision) === 'approved'
    && Boolean(reviewer) && !PLACEHOLDER.test(reviewer)
    && validIsoDate(review.reviewedAt ?? review.reviewed_at)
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
    if (!validIsoDate(field(record, 'reviewedAt', 'reviewed_at'))) errors.push(`${prefix}: reviewed date is required`);
    if (!validIsoDate(field(record, 'publishedAt', 'published_at'))) errors.push(`${prefix}: published date is required`);
    if (text(field(record, 'offlineAt', 'offline_at'))) errors.push(`${prefix}: offline entries are not publishable`);
    const sources = Array.isArray(record.sources) ? record.sources : [];
    if (!sources.some(completeCatalogSource)) errors.push(`${prefix}: complete HTTPS source, license, date, and region are required`);
    const reviews = Array.isArray(record.reviews) ? record.reviews : [];
    if (!reviews.some((review) => matchingCatalogReview(review, version))) errors.push(`${prefix}: approved matching-version review is required`);
    if (kind === 'career') {
      const serialized = JSON.stringify(record.content ?? '');
      if (!text(record.family) || PLACEHOLDER.test(text(record.family)) || !text(record.summary)
        || !record.content || typeof record.content !== 'object' || Array.isArray(record.content)
        || !Object.keys(record.content as CatalogRecord).length || PLACEHOLDER.test(`${text(record.summary)} ${serialized}`)) {
        errors.push(`${prefix}: complete non-placeholder career family, summary, and content are required`);
      }
    } else {
      const requiredText = [record.intent, record.structure].map(text);
      if (!['behavioral', 'situational', 'role-specific', 'self-check'].includes(text(field(record, 'interviewType', 'interview_type')))
        || !completeTextArray(field(record, 'careerTags', 'career_tags'))
        || !completeTextArray(field(record, 'competencyTags', 'competency_tags'))
        || requiredText.some((value) => !value || PLACEHOLDER.test(value))
        || !completeTextArray(field(record, 'evidencePrompts', 'evidence_prompts'))
        || !completeTextArray(record.pitfalls)) {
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
