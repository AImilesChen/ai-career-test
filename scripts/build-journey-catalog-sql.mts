import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { catalogLaunchDecision, validateCatalogImport, type CatalogKind } from '../src/lib/journey-catalog.ts';

type RecordValue = Record<string, unknown>;
const root = process.cwd();
const output = resolve(process.argv[2] || '.catalog-import');

function text(value: unknown): string { return typeof value === 'string' ? value : ''; }
function array(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function object(value: unknown): RecordValue { return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {}; }
function sql(value: unknown): string {
  if (value === null || value === undefined || value === '') return value === '' ? "''" : 'NULL';
  if (typeof value === 'number') return String(value);
  return `'${String(value).replaceAll("'", "''")}'`;
}
function id(kind: CatalogKind, slug: string): string { return `${kind}-${slug}`; }

async function load(directory: string): Promise<RecordValue[]> {
  const files = (await readdir(resolve(root, directory))).filter((file) => file.endsWith('.json') && file !== 'manifest.json').sort();
  return Promise.all(files.map(async (file) => JSON.parse(await readFile(resolve(root, directory, file), 'utf8')) as RecordValue));
}

const careers = await load('content/catalog/careers');
const interviews = await load('content/catalog/interview-prep');
for (const [kind, records, groups] of [
  ['career', careers, new Set(careers.map((record) => text(record.family))).size],
  ['interview', interviews, new Set(interviews.map((record) => text(record.interviewType))).size],
] as const) {
  const validation = validateCatalogImport(kind, records);
  const launch = catalogLaunchDecision(kind, records.length, groups);
  if (!validation.valid || !launch.ready || records.length !== launch.minimumEntries || groups !== launch.minimumGroups) {
    throw new Error(`${kind} corpus is not an exact launch corpus: ${validation.errors.join('; ') || JSON.stringify({ records: records.length, groups, launch })}`);
  }
}

const relationTargets = new Map<string, string>();
for (const [kind, records] of [['career', careers], ['interview', interviews]] as const) {
  const groups = new Map<string, RecordValue[]>();
  for (const record of records) {
    const key = text(kind === 'career' ? record.family : record.interviewType);
    groups.set(key, [...(groups.get(key) || []), record]);
  }
  for (const values of groups.values()) values.forEach((record, index) => {
    relationTargets.set(id(kind, text(record.slug)), id(kind, text(values[(index + 1) % values.length].slug)));
  });
}

const units: string[][] = [];
const now = new Date().toISOString();

for (const record of careers) {
  const slug = text(record.slug); const entryId = id('career', slug); const unit: string[] = [];
  unit.push(`INSERT INTO career_catalog_entries (id,slug,title,family,summary,content_json,region,status,reviewed_at,published_at,offline_at,replacement_slug,version,created_at,updated_at,publication_valid,publication_validated_at,publication_validation_version) VALUES (${[
    entryId, slug, record.title, record.family, record.summary, JSON.stringify(object(record.content)), record.region, record.status,
    record.reviewedAt, record.publishedAt, record.offlineAt, record.replacementSlug, record.version, now, now, 0, null, 1,
  ].map(sql).join(',')}) ON CONFLICT(id) DO UPDATE SET slug=excluded.slug,title=excluded.title,family=excluded.family,summary=excluded.summary,content_json=excluded.content_json,region=excluded.region,status=excluded.status,reviewed_at=excluded.reviewed_at,published_at=excluded.published_at,offline_at=excluded.offline_at,replacement_slug=excluded.replacement_slug,version=excluded.version,updated_at=excluded.updated_at,publication_valid=0,publication_validated_at=NULL,publication_validation_version=excluded.publication_validation_version;`);
  unit.push(`DELETE FROM career_catalog_sources WHERE entry_id=${sql(entryId)};`, `DELETE FROM career_catalog_reviews WHERE entry_id=${sql(entryId)};`, `DELETE FROM career_catalog_relations WHERE entry_id=${sql(entryId)};`);
  array(record.sources).forEach((raw, index) => { const source = object(raw); unit.push(`INSERT INTO career_catalog_sources (id,entry_id,source_url,source_title,license,source_date,region,created_at) VALUES (${[`${entryId}-source-${index + 1}`,entryId,source.url,source.title,source.license,source.date,source.region,now].map(sql).join(',')});`); });
  array(record.reviews).forEach((raw, index) => { const review = object(raw); unit.push(`INSERT INTO career_catalog_reviews (id,entry_id,reviewer_id,decision,reviewed_at,version) VALUES (${[`${entryId}-review-${index + 1}`,entryId,review.reviewerId,review.decision,review.reviewedAt,review.version].map(sql).join(',')});`); });
  unit.push(`UPDATE career_catalog_entries SET publication_valid=1,publication_validated_at=${sql(now)},publication_validation_version=1 WHERE id=${sql(entryId)};`);
  units.push(unit);
}
for (const record of interviews) {
  const slug = text(record.slug); const entryId = id('interview', slug); const unit: string[] = [];
  unit.push(`INSERT INTO interview_catalog_entries (id,slug,title,interview_type,career_tags_json,competency_tags_json,intent,structure,evidence_prompts_json,pitfalls_json,status,reviewed_at,published_at,offline_at,replacement_slug,version,created_at,updated_at,publication_valid,publication_validated_at,publication_validation_version) VALUES (${[
    entryId, slug, record.title, record.interviewType, JSON.stringify(array(record.careerTags)), JSON.stringify(array(record.competencyTags)), record.intent,
    record.structure, JSON.stringify(array(record.evidencePrompts)), JSON.stringify(array(record.pitfalls)), record.status, record.reviewedAt,
    record.publishedAt, record.offlineAt, record.replacementSlug, record.version, now, now, 0, null, 1,
  ].map(sql).join(',')}) ON CONFLICT(id) DO UPDATE SET slug=excluded.slug,title=excluded.title,interview_type=excluded.interview_type,career_tags_json=excluded.career_tags_json,competency_tags_json=excluded.competency_tags_json,intent=excluded.intent,structure=excluded.structure,evidence_prompts_json=excluded.evidence_prompts_json,pitfalls_json=excluded.pitfalls_json,status=excluded.status,reviewed_at=excluded.reviewed_at,published_at=excluded.published_at,offline_at=excluded.offline_at,replacement_slug=excluded.replacement_slug,version=excluded.version,updated_at=excluded.updated_at,publication_valid=0,publication_validated_at=NULL,publication_validation_version=excluded.publication_validation_version;`);
  unit.push(`DELETE FROM interview_catalog_sources WHERE entry_id=${sql(entryId)};`, `DELETE FROM interview_catalog_reviews WHERE entry_id=${sql(entryId)};`, `DELETE FROM interview_catalog_relations WHERE entry_id=${sql(entryId)};`);
  array(record.sources).forEach((raw, index) => { const source = object(raw); unit.push(`INSERT INTO interview_catalog_sources (id,entry_id,source_url,source_title,license,source_date,region,created_at) VALUES (${[`${entryId}-source-${index + 1}`,entryId,source.url,source.title,source.license,source.date,source.region,now].map(sql).join(',')});`); });
  array(record.reviews).forEach((raw, index) => { const review = object(raw); unit.push(`INSERT INTO interview_catalog_reviews (id,entry_id,reviewer_id,decision,reviewed_at,version) VALUES (${[`${entryId}-review-${index + 1}`,entryId,review.reviewerId,review.decision,review.reviewedAt,review.version].map(sql).join(',')});`); });
  unit.push(`UPDATE interview_catalog_entries SET publication_valid=1,publication_validated_at=${sql(now)},publication_validation_version=1 WHERE id=${sql(entryId)};`);
  units.push(unit);
}

for (const [entryId, relatedId] of relationTargets) {
  const kind = entryId.startsWith('career-') ? 'career' : 'interview';
  units.push([`INSERT INTO ${kind}_catalog_relations (id,entry_id,related_entry_id,relation_type,created_at) VALUES (${[`${entryId}-related`,entryId,relatedId,'related',now].map(sql).join(',')});`]);
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true, mode: 0o700 });
const chunks: string[][] = [];
let chunk: string[] = [];
let bytes = 0;
for (const unit of units) {
  const unitBytes = unit.reduce((total, statement) => total + Buffer.byteLength(statement) + 1, 0);
  if (unitBytes > 72_000) throw new Error(`Catalog record import unit exceeds D1 chunk limit: ${unitBytes} bytes`);
  if (chunk.length && bytes + unitBytes > 72_000) {
    chunks.push(chunk); chunk = []; bytes = 0;
  }
  chunk.push(...unit); bytes += unitBytes;
}
if (chunk.length) chunks.push(chunk);
for (const [index, statements] of chunks.entries()) {
  const body = ['PRAGMA foreign_keys=ON;', ...statements, ''].join('\n');
  await writeFile(resolve(output, `catalog-import-${String(index + 1).padStart(2, '0')}.sql`), body, { mode: 0o600 });
}
const publicMarker = "publication_validation_version=1 AND publication_valid=1 AND publication_validated_at IS NOT NULL AND status='published' AND offline_at IS NULL";
const invalidPublicMarker = "publication_validation_version IS NULL OR publication_validation_version<>1 OR publication_valid IS NULL OR publication_valid<>1 OR publication_validated_at IS NULL OR status IS NULL OR status<>'published' OR offline_at IS NOT NULL";
const verify = [
  `SELECT 'career' AS kind, COUNT(*) AS entries, COUNT(DISTINCT family) AS groups_count FROM career_catalog_entries WHERE id LIKE 'career-%' AND ${publicMarker};`,
  `SELECT 'interview' AS kind, COUNT(*) AS entries, COUNT(DISTINCT interview_type) AS groups_count FROM interview_catalog_entries WHERE id LIKE 'interview-%' AND ${publicMarker};`,
  `SELECT (SELECT COUNT(*) FROM career_catalog_entries WHERE id LIKE 'career-%' AND (${invalidPublicMarker})) AS career_invalid_markers,(SELECT COUNT(*) FROM interview_catalog_entries WHERE id LIKE 'interview-%' AND (${invalidPublicMarker})) AS interview_invalid_markers;`,
  "SELECT (SELECT COUNT(*) FROM career_catalog_sources WHERE entry_id LIKE 'career-%') AS career_sources,(SELECT COUNT(*) FROM career_catalog_reviews WHERE entry_id LIKE 'career-%') AS career_reviews,(SELECT COUNT(*) FROM interview_catalog_sources WHERE entry_id LIKE 'interview-%') AS interview_sources,(SELECT COUNT(*) FROM interview_catalog_reviews WHERE entry_id LIKE 'interview-%') AS interview_reviews;",
  '',
].join('\n');
await writeFile(resolve(output, 'catalog-verify.sql'), verify, { mode: 0o600 });
console.log(`Catalog SQL written to ${output} in ${chunks.length} chunks: ${careers.length} careers, ${interviews.length} interview guides.`);
