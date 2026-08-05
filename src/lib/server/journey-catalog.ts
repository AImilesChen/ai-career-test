import { env, type CloudflareEnv } from './env';
import { type JourneyDb } from './journey';
import { CATALOG_PAGE_SIZE, catalogLaunchDecision, resolveCatalogAvailability, sanitizeCatalogFilters, type CatalogKind } from '@/lib/journey-catalog';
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

const PLACEHOLDERS = ['tbd', 'todo', 'placeholder', 'coming soon', 'lorem ipsum', 'sample content'] as const;
const PLACEHOLDERS_JSON = JSON.stringify(PLACEHOLDERS);

function nonPlaceholderSql(expression: string): string {
  return `trim(${expression})<>'' AND NOT EXISTS (SELECT 1 FROM json_each('${PLACEHOLDERS_JSON}') placeholder
    WHERE lower(${expression}) LIKE '%'||placeholder.value||'%')`;
}

function validIsoDateSql(expression: string): string {
  return `CASE
    WHEN length(${expression})=10 THEN strftime('%Y-%m-%d',${expression})=${expression}
    WHEN length(${expression})=20 THEN strftime('%Y-%m-%dT%H:%M:%SZ',${expression})=${expression}
    WHEN length(${expression})=24 THEN strftime('%Y-%m-%dT%H:%M:%fZ',${expression})=${expression}
    ELSE 0 END`;
}

function validHttpsUrlSql(expression: string): string {
  const tail = `substr(${expression},9)`;
  const hostEnd = `min(instr(${tail}||'/','/'),instr(${tail}||'?','?'),instr(${tail}||'#','#'))`;
  const host = `substr(${tail},1,${hostEnd}-1)`;
  const invalidLabel = `NOT EXISTS (WITH RECURSIVE labels(rest,label) AS (
      SELECT ${host}||'.',NULL
      UNION ALL
      SELECT substr(rest,instr(rest,'.')+1),substr(rest,1,instr(rest,'.')-1) FROM labels WHERE rest<>''
    ) SELECT 1 FROM labels WHERE label IS NOT NULL AND (length(label) NOT BETWEEN 1 AND 63
      OR substr(label,1,1) NOT GLOB '[A-Za-z0-9]' OR substr(label,-1,1) NOT GLOB '[A-Za-z0-9]'))`;
  const disallowedCodePoints = [
    ...Array.from({ length: 33 }, (_, code) => code), 127, 160, 5760,
    ...Array.from({ length: 11 }, (_, offset) => 8192 + offset),
    8232, 8233, 8239, 8287, 12288, 65279,
  ];
  const controls = `NOT EXISTS (SELECT 1 FROM json_each('[${disallowedCodePoints.join(',')}]') codepoint
    WHERE instr(${expression},char(codepoint.value))>0)`;
  return `${expression} LIKE 'https://%' AND trim(${expression})=${expression}
    AND ${controls}
    AND length(${host}) BETWEEN 3 AND 253 AND ${host} NOT GLOB '*[^A-Za-z0-9.-]*' AND instr(${host},'.')>1
    AND ${invalidLabel}`;
}

function validJsonStringArraySql(expression: string): string {
  return `CASE WHEN json_valid(${expression}) THEN json_type(${expression})='array' AND json_array_length(${expression})>0
    AND NOT EXISTS (SELECT 1 FROM json_each(${expression}) j WHERE j.type<>'text' OR NOT (${nonPlaceholderSql('j.value')})) ELSE 0 END`;
}

/** The single runtime public-publication predicate reused by corpus, list, detail, sitemap, relations, and replacements. */
export function catalogPublicationEligibilitySql(kind: CatalogKind, alias = 'e'): string {
  const { sourceTable, reviewTable } = config[kind];
  const common = `${alias}.slug GLOB '[a-z0-9]*' AND ${alias}.slug NOT GLOB '*[^a-z0-9-]*' AND length(${alias}.slug)<=80
    AND ${nonPlaceholderSql(`${alias}.title`)} AND ${alias}.status='published' AND typeof(${alias}.version)='integer' AND ${alias}.version >= 1
    AND ${validIsoDateSql(`${alias}.reviewed_at`)} AND ${validIsoDateSql(`${alias}.published_at`)} AND ${alias}.offline_at IS NULL
    AND EXISTS (SELECT 1 FROM ${sourceTable} s WHERE s.entry_id=${alias}.id AND ${validHttpsUrlSql('s.source_url')}
      AND ${nonPlaceholderSql('s.source_url')}
      AND ${nonPlaceholderSql('s.source_title')} AND ${nonPlaceholderSql('s.license')}
      AND ${validIsoDateSql('s.source_date')} AND ${nonPlaceholderSql('s.region')})
    AND EXISTS (SELECT 1 FROM ${reviewTable} r WHERE r.entry_id=${alias}.id AND r.decision='approved'
      AND ${nonPlaceholderSql('r.reviewer_id')} AND ${validIsoDateSql('r.reviewed_at')} AND r.version=${alias}.version)`;
  if (kind === 'career') {
    return `${common} AND ${nonPlaceholderSql(`${alias}.family`)} AND ${nonPlaceholderSql(`${alias}.summary`)}
      AND CASE WHEN json_valid(${alias}.content_json) THEN json_type(${alias}.content_json)='object'
        AND EXISTS (SELECT 1 FROM json_each(${alias}.content_json))
        AND NOT EXISTS (SELECT 1 FROM json_each('${PLACEHOLDERS_JSON}') placeholder
          WHERE lower(${alias}.content_json) LIKE '%'||placeholder.value||'%') ELSE 0 END`;
  }
  return `${common} AND ${alias}.interview_type IN ('behavioral','situational','role-specific','self-check')
    AND ${validJsonStringArraySql(`${alias}.career_tags_json`)} AND ${validJsonStringArraySql(`${alias}.competency_tags_json`)}
    AND ${nonPlaceholderSql(`${alias}.intent`)} AND ${nonPlaceholderSql(`${alias}.structure`)}
    AND ${validJsonStringArraySql(`${alias}.evidence_prompts_json`)} AND ${validJsonStringArraySql(`${alias}.pitfalls_json`)}`;
}

function eligibleSql(kind: CatalogKind): string {
  return catalogPublicationEligibilitySql(kind);
}

export async function listEligibleInterviewCatalogItems(db: Pick<JourneyDb, 'prepare'>): Promise<Row[]> {
  const rows = await db.prepare(`SELECT e.id,e.slug,e.title,e.interview_type,e.career_tags_json,e.competency_tags_json,
      e.intent,e.structure,e.evidence_prompts_json,e.pitfalls_json,e.version,e.reviewed_at,e.published_at
    FROM interview_catalog_entries e WHERE ${eligibleSql('interview')}
    ORDER BY e.interview_type,e.title,e.id`).all<Row>();
  return rows.results;
}

export async function getEligibleInterviewCatalogItem(db: Pick<JourneyDb, 'prepare'>, itemId: string, version?: number): Promise<Row | null> {
  const versionClause = version === undefined ? '' : ' AND e.version=?';
  const statement = db.prepare(`SELECT e.id,e.version,e.title,e.interview_type FROM interview_catalog_entries e
    WHERE ${eligibleSql('interview')} AND e.id=?${versionClause} LIMIT 1`);
  return version === undefined ? statement.bind(itemId).first<Row>() : statement.bind(itemId, version).first<Row>();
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
  const offset = (filters.page - 1) * CATALOG_PAGE_SIZE;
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
  return {
    items: rows.results.slice(0, CATALOG_PAGE_SIZE),
    page: filters.page,
    hasNext: rows.results.length > CATALOG_PAGE_SIZE,
    launch,
    filters,
  };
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
  if (availability.status === 200) {
    const eligible = await db.prepare(`SELECT 1 AS eligible FROM ${table} e WHERE e.id=? AND ${eligibleSql(kind)} LIMIT 1`)
      .bind(entry.id).first<{ eligible: number }>();
    if (!eligible) availability = { status: 503 };
  }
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
  if (availability.status === 503) {
    return { entry: {}, sources: [], reviews: [], relations: [], availability, launch };
  }
  const publicEntry = { ...entry };
  delete publicEntry.id;
  delete publicEntry.replacement_slug;
  if (availability.status !== 200) {
    return { entry: publicEntry, sources: [], reviews: [], relations: [], availability, launch };
  }
  if (kind === 'interview') publicEntry.practice_item_id = entry.id;
  const sources = await db.prepare(`SELECT source_url,source_title,license,source_date,region FROM ${sourceTable}
    WHERE entry_id=? AND ${validHttpsUrlSql('source_url')} AND ${nonPlaceholderSql('source_url')}
      AND ${nonPlaceholderSql('source_title')} AND ${nonPlaceholderSql('license')} AND ${validIsoDateSql('source_date')}
      AND ${nonPlaceholderSql('region')} ORDER BY source_title`)
    .bind(entry.id).all<Row>();
  const reviews = await db.prepare(`SELECT decision,reviewed_at,version FROM ${reviewTable}
    WHERE entry_id=? AND decision='approved' AND version=? AND ${nonPlaceholderSql('reviewer_id')}
      AND ${validIsoDateSql('reviewed_at')} ORDER BY reviewed_at DESC`)
    .bind(entry.id, entry.version).all<Row>();
  if (!sources.results.length || !reviews.results.length) availability = { status: 503 };
  const relations = availability.status === 200
    ? await db.prepare(`SELECT related.slug,related.title FROM ${relationTable} rel JOIN ${table} related ON related.id=rel.related_entry_id
        WHERE rel.entry_id=? AND ${eligibleSql(kind).replaceAll('e.', 'related.')}`).bind(entry.id).all<Row>()
    : { results: [] as Row[] };
  if (availability.status !== 200) return { entry: {}, sources: [], reviews: [], relations: [], availability, launch };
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