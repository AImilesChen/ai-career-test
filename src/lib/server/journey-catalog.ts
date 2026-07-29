import { env, type CloudflareEnv } from './env';
import { type JourneyDb } from './journey';
import { catalogLaunchDecision, resolveCatalogAvailability, sanitizeCatalogFilters, type CatalogKind } from '@/lib/journey-catalog';
import { featureEnabled, JourneyError } from '@/lib/journey-contract';

type Row = Record<string, unknown>;
const config = {
  career: {
    flag: 'CAREER_CATALOG_PUBLIC_ENABLED', table: 'career_catalog_entries', sourceTable: 'career_catalog_sources',
    reviewTable: 'career_catalog_reviews', relationTable: 'career_catalog_relations', group: 'family', basePath: '/careers',
  },
  interview: {
    flag: 'INTERVIEW_CATALOG_PUBLIC_ENABLED', table: 'interview_catalog_entries', sourceTable: 'interview_catalog_sources',
    reviewTable: 'interview_catalog_reviews', relationTable: 'interview_catalog_relations', group: 'interview_type', basePath: '/interview-prep',
  },
} as const;

function runtime(): CloudflareEnv { return env(); }

export function isPublicCatalogEnabled(kind: CatalogKind, current: CloudflareEnv = runtime()): boolean {
  const key = config[kind].flag;
  return featureEnabled({ [key]: current[key] }, key);
}

function assertPublicEnabled(kind: CatalogKind, current: CloudflareEnv): void {
  if (!isPublicCatalogEnabled(kind, current)) throw new JourneyError('FEATURE_DISABLED', 404);
}

function eligibleSql(kind: CatalogKind): string {
  const { sourceTable, reviewTable } = config[kind];
  return `e.status='published' AND e.reviewed_at IS NOT NULL AND e.published_at IS NOT NULL AND e.offline_at IS NULL
    AND EXISTS (SELECT 1 FROM ${sourceTable} s WHERE s.entry_id=e.id AND s.source_url LIKE 'https://%' AND trim(s.source_title)<>'' AND trim(s.license)<>'' AND trim(s.source_date)<>'' AND trim(s.region)<>'')
    AND EXISTS (SELECT 1 FROM ${reviewTable} r WHERE r.entry_id=e.id AND r.decision='approved' AND r.version=e.version)`;
}

async function assertCorpusReady(kind: CatalogKind, db: JourneyDb) {
  const { table, group } = config[kind];
  const counts = await db.prepare(`SELECT COUNT(*) AS entries, COUNT(DISTINCT e.${group}) AS groups FROM ${table} e WHERE ${eligibleSql(kind)}`)
    .first<{ entries: number; groups: number }>();
  const launch = catalogLaunchDecision(kind, Number(counts?.entries || 0), Number(counts?.groups || 0));
  if (!launch.ready) throw new JourneyError('CONTENT_NOT_READY', 503);
  return launch;
}

export async function getCatalogReadiness(kind: CatalogKind) {
  const current = runtime();
  assertPublicEnabled(kind, current);
  return assertCorpusReady(kind, current.DB as JourneyDb);
}

export async function listPublicCatalog(kind: CatalogKind, input: Record<string, string | undefined>) {
  const current = runtime();
  assertPublicEnabled(kind, current);
  const db = current.DB as JourneyDb;
  const launch = await assertCorpusReady(kind, db);
  const filters = sanitizeCatalogFilters(input);
  const like = `%${filters.q}%`;
  const offset = (filters.page - 1) * 24;
  const { table, group } = config[kind];
  const kindFilters = kind === 'career'
    ? `AND (?='' OR e.family=?) AND (?='' OR e.content_json LIKE ?) AND (?='' OR e.content_json LIKE ?)`
    : `AND (?='' OR e.career_tags_json LIKE ?) AND (?='' OR e.competency_tags_json LIKE ?) AND (?='' OR e.interview_type=?)`;
  const binds = kind === 'career'
    ? [filters.family, filters.family, filters.context, `%${filters.context}%`, filters.entry, `%${filters.entry}%`]
    : [filters.career, `%${filters.career}%`, filters.competency, `%${filters.competency}%`, filters.type, filters.type];
  const summary = kind === 'career' ? 'e.summary' : 'e.intent';
  const rows = await db.prepare(`SELECT e.slug,e.title,e.${group} AS group_name,${summary} AS summary,e.version,e.reviewed_at,e.published_at
    FROM ${table} e WHERE ${eligibleSql(kind)} AND (?='' OR e.title LIKE ? OR ${summary} LIKE ?) ${kindFilters}
    ORDER BY e.title LIMIT 25 OFFSET ?`)
    .bind(filters.q, like, like, ...binds, offset).all<Row>();
  return { items: rows.results.slice(0, 24), page: filters.page, hasNext: rows.results.length > 24, launch, filters };
}

export async function getPublicCatalogEntry(kind: CatalogKind, slug: string) {
  const current = runtime();
  assertPublicEnabled(kind, current);
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) throw new JourneyError('RESOURCE_NOT_FOUND', 404);
  const db = current.DB as JourneyDb;
  const launch = await assertCorpusReady(kind, db);
  const { table, sourceTable, reviewTable, relationTable } = config[kind];
  const detailProjection = kind === 'career'
    ? 'id,slug,title,family,summary,content_json,region,status,reviewed_at,published_at,version,offline_at,replacement_slug'
    : 'id,slug,title,interview_type,career_tags_json,competency_tags_json,intent,structure,evidence_prompts_json,pitfalls_json,status,reviewed_at,published_at,version,offline_at,replacement_slug';
  const entry = await db.prepare(`SELECT ${detailProjection} FROM ${table} WHERE slug=? LIMIT 1`).bind(slug).first<Row>();
  if (!entry) throw new JourneyError('RESOURCE_NOT_FOUND', 404);
  let availability = resolveCatalogAvailability({
    status: String(entry.status) as 'draft' | 'published' | 'offline', reviewedAt: entry.reviewed_at ? String(entry.reviewed_at) : null,
    publishedAt: entry.published_at ? String(entry.published_at) : null, offlineAt: entry.offline_at ? String(entry.offline_at) : null,
    replacementSlug: entry.replacement_slug ? String(entry.replacement_slug) : null,
  });
  if (availability.status === 301) {
    const replacementSlug = availability.location || '';
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(replacementSlug) || replacementSlug === slug) {
      availability = { status: 410 };
    } else {
      const replacement = await db.prepare(`SELECT e.slug FROM ${table} e WHERE e.slug=? AND ${eligibleSql(kind)}
        AND (e.replacement_slug IS NULL OR trim(e.replacement_slug)='') LIMIT 1`).bind(replacementSlug).first<{ slug: string }>();
      availability = replacement ? { status: 301, location: replacement.slug } : { status: 410 };
    }
  }
  const publicEntry = { ...entry };
  delete publicEntry.id;
  delete publicEntry.replacement_slug;
  if (availability.status !== 200) {
    return { entry: publicEntry, sources: [], reviews: [], relations: [], availability, launch };
  }
  const sources = await db.prepare(`SELECT source_url,source_title,license,source_date,region FROM ${sourceTable}
    WHERE entry_id=? AND source_url LIKE 'https://%' AND trim(source_title)<>'' AND trim(license)<>'' AND trim(source_date)<>'' AND trim(region)<>'' ORDER BY source_title`)
    .bind(entry.id).all<Row>();
  const reviews = await db.prepare(`SELECT decision,reviewed_at,version FROM ${reviewTable} WHERE entry_id=? AND decision='approved' AND version=? ORDER BY reviewed_at DESC`)
    .bind(entry.id, entry.version).all<Row>();
  if (!sources.results.length || !reviews.results.length) availability = { status: 503 };
  const relations = availability.status === 200
    ? await db.prepare(`SELECT related.slug,related.title FROM ${relationTable} rel JOIN ${table} related ON related.id=rel.related_entry_id
        WHERE rel.entry_id=? AND ${eligibleSql(kind).replaceAll('e.', 'related.')}`).bind(entry.id).all<Row>()
    : { results: [] as Row[] };
  return { entry: publicEntry, sources: sources.results, reviews: reviews.results, relations: relations.results, availability, launch };
}

export async function listSitemapCatalogSlugs(kind: CatalogKind): Promise<string[]> {
  const current = runtime();
  assertPublicEnabled(kind, current);
  const db = current.DB as JourneyDb;
  await assertCorpusReady(kind, db);
  const { table, basePath } = config[kind];
  const rows = await db.prepare(`SELECT e.slug FROM ${table} e WHERE ${eligibleSql(kind)} ORDER BY e.slug`).all<{ slug: string }>();
  return [basePath, ...rows.results.map((row) => `${basePath}/${row.slug}`)];
}