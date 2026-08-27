import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOG_PAGE_SIZE, sanitizeCatalogFilters, validHttpsUrl, type CatalogKind } from '@/lib/journey-catalog';
import { catalogPublicationEligibilitySql, catalogReviewDetailEligibilitySql, catalogSourceDetailEligibilitySql } from './journey-catalog';

let db: DatabaseSync;

function createCatalogTables() {
  db.exec(`
    CREATE TABLE career_catalog_entries (
      id TEXT, slug TEXT, title TEXT, family TEXT, summary TEXT, content_json TEXT, region TEXT,
      status TEXT, reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER,
      publication_valid INTEGER NOT NULL DEFAULT 0, publication_validated_at TEXT, publication_validation_version INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE interview_catalog_entries (
      id TEXT, slug TEXT, title TEXT, interview_type TEXT, career_tags_json TEXT, competency_tags_json TEXT,
      intent TEXT, structure TEXT, evidence_prompts_json TEXT, pitfalls_json TEXT, status TEXT,
      reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER,
      publication_valid INTEGER NOT NULL DEFAULT 0, publication_validated_at TEXT, publication_validation_version INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX idx_career_catalog_public_title
      ON career_catalog_entries(publication_validation_version,publication_valid,status,offline_at,title);
    CREATE INDEX idx_interview_catalog_public_title
      ON interview_catalog_entries(publication_validation_version,publication_valid,status,offline_at,title);
    CREATE INDEX idx_career_catalog_public_group_title
      ON career_catalog_entries(publication_validation_version,publication_valid,status,offline_at,family,title,id);
    CREATE INDEX idx_interview_catalog_public_group_title
      ON interview_catalog_entries(publication_validation_version,publication_valid,status,offline_at,interview_type,title,id);
    CREATE INDEX idx_career_catalog_public_slug
      ON career_catalog_entries(publication_validation_version,publication_valid,status,offline_at,slug);
    CREATE INDEX idx_interview_catalog_public_slug
      ON interview_catalog_entries(publication_validation_version,publication_valid,status,offline_at,slug);
  `);
}

function insert(kind: CatalogKind, publicationValid: number) {
  if (kind === 'career') {
    db.prepare(`INSERT INTO career_catalog_entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      'career_1', 'product-manager', 'Product Manager', 'Technology', 'Build useful products.',
      JSON.stringify({ tasks: ['Discovery'] }), 'US', 'published', '2026-07-20', '2026-07-21T10:00:00Z',
      null, null, 2, publicationValid, publicationValid ? '2026-07-21T10:00:00Z' : null, 1,
    );
  } else {
    db.prepare(`INSERT INTO interview_catalog_entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      'interview_1', 'behavioral-impact', 'Describe measurable impact', 'behavioral', '["product"]', '["impact"]',
      'Assess evidence and ownership.', 'Situation, action, result, reflection.', '["What changed?"]', '["Unsupported claims"]',
      'published', '2026-07-20', '2026-07-21T10:00:00Z', null, null, 2,
      publicationValid, publicationValid ? '2026-07-21T10:00:00Z' : null, 1,
    );
  }
}

function eligible(kind: CatalogKind): number {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${kind}_catalog_entries e WHERE ${catalogPublicationEligibilitySql(kind)}`).get() as { count: number };
  return row.count;
}

function launchCorpusSql(): string {
  const statements = [
    `CREATE TABLE career_catalog_entries (id TEXT, slug TEXT, title TEXT, family TEXT, summary TEXT, content_json TEXT, region TEXT, status TEXT, reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER, publication_valid INTEGER, publication_validated_at TEXT, publication_validation_version INTEGER)`,
    `CREATE TABLE interview_catalog_entries (id TEXT, slug TEXT, title TEXT, interview_type TEXT, career_tags_json TEXT, competency_tags_json TEXT, intent TEXT, structure TEXT, evidence_prompts_json TEXT, pitfalls_json TEXT, status TEXT, reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER, publication_valid INTEGER, publication_validated_at TEXT, publication_validation_version INTEGER)`,
    `CREATE INDEX idx_career_catalog_public_title ON career_catalog_entries(publication_validation_version,publication_valid,status,offline_at,title)`,
    `CREATE INDEX idx_interview_catalog_public_title ON interview_catalog_entries(publication_validation_version,publication_valid,status,offline_at,title)`,
    `CREATE INDEX idx_career_catalog_public_group_title ON career_catalog_entries(publication_validation_version,publication_valid,status,offline_at,family,title,id)`,
    `CREATE INDEX idx_interview_catalog_public_group_title ON interview_catalog_entries(publication_validation_version,publication_valid,status,offline_at,interview_type,title,id)`,
    `CREATE INDEX idx_career_catalog_public_slug ON career_catalog_entries(publication_validation_version,publication_valid,status,offline_at,slug)`,
    `CREATE INDEX idx_interview_catalog_public_slug ON interview_catalog_entries(publication_validation_version,publication_valid,status,offline_at,slug)`,
  ];
  for (let index = 0; index < 24; index += 1) {
    statements.push(`INSERT INTO career_catalog_entries VALUES ('career_${index}','career-${index}','Career ${index}','Family ${index % 6}','Summary','{}','US','published','2026-07-20','2026-07-21T10:00:00Z',NULL,NULL,2,1,'2026-07-21T10:00:00Z',1)`);
  }
  const interviewTypes = ['behavioral', 'situational', 'role-specific', 'self-check'];
  for (let index = 0; index < 60; index += 1) {
    statements.push(`INSERT INTO interview_catalog_entries VALUES ('interview_${index}','interview-${index}','Interview ${index}','${interviewTypes[index % interviewTypes.length]}','[]','[]','Intent','Structure','[]','[]','published','2026-07-20','2026-07-21T10:00:00Z',NULL,NULL,2,1,'2026-07-21T10:00:00Z',1)`);
  }
  const careerPredicate = catalogPublicationEligibilitySql('career');
  const interviewPredicate = catalogPublicationEligibilitySql('interview');
  statements.push(
    `SELECT 'career_readiness' AS check_name, COUNT(*) AS entries, COUNT(DISTINCT e.family) AS groups_count FROM career_catalog_entries e WHERE ${careerPredicate}`,
    `SELECT 'career_list' AS check_name, COUNT(*) AS visible FROM (SELECT e.slug FROM career_catalog_entries e WHERE ${careerPredicate} ORDER BY e.title LIMIT 25)`,
    `SELECT 'interview_readiness' AS check_name, COUNT(*) AS entries, COUNT(DISTINCT e.interview_type) AS groups_count FROM interview_catalog_entries e WHERE ${interviewPredicate}`,
    `SELECT 'interview_list' AS check_name, COUNT(*) AS visible FROM (SELECT e.slug FROM interview_catalog_entries e WHERE ${interviewPredicate} ORDER BY e.title LIMIT 25)`,
  );
  return `${statements.join(';\n')};\n`;
}

function executeLaunchCorpusInWranglerD1(): unknown[] {
  const directory = mkdtempSync(join(tmpdir(), 'career-catalog-d1-marker-'));
  const sqlPath = join(directory, 'launch-corpus.sql');
  const persistPath = join(directory, 'state');
  try {
    writeFileSync(sqlPath, launchCorpusSql());
    const execution = spawnSync('npx', [
      '--yes', 'wrangler@4.115.0', 'd1', 'execute', 'ai_career_test', '--local',
      '--persist-to', persistPath, '--file', sqlPath, '--json',
    ], { cwd: process.cwd(), encoding: 'utf8' });
    if (execution.status !== 0) throw new Error(`Wrangler D1 execution failed (${execution.status}):\n${execution.stderr || execution.stdout}`);
    return JSON.parse(execution.stdout) as unknown[];
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  createCatalogTables();
});
afterEach(() => db.close());

describe('prevalidated catalog publication marker', () => {
  it.each(['career', 'interview'] as const)('keeps the hot %s predicate simple and indexable', (kind) => {
    const predicate = catalogPublicationEligibilitySql(kind);
    expect(predicate).toBe("e.publication_validation_version=1 AND e.publication_valid=1 AND e.publication_validated_at IS NOT NULL AND e.status='published' AND e.offline_at IS NULL");
    for (const fragment of ['json_each', 'json_valid', 'strftime', 'WITH RECURSIVE', 'LIKE']) expect(predicate).not.toContain(fragment);
  });

  it('keeps canonical source and review validation aligned with detail SQL', () => {
    db.exec(`
      CREATE TABLE source_contract (source_url TEXT,source_title TEXT,license TEXT,source_date TEXT,region TEXT);
      CREATE TABLE review_contract (reviewer_id TEXT,decision TEXT,reviewed_at TEXT);
      INSERT INTO source_contract VALUES
        ('https://example.org?edition=1','Query guide','CC BY','2026-07-01','US'),
        ('https://example.org#edition-1','Hash guide','CC BY','2026-07-01','US'),
        ('https://placeholder.example/guide','   ','   ','2026-07-01','   '),
        ('https://example.org/guide','Timestamp guide','CC BY','2026-07-01T10:00:00Z','US');
      INSERT INTO review_contract VALUES
        ('reviewer-1','approved','2026-07-01'),
        ('TBD','approved','2026-07-01'),
        ('reviewer-2','approved','2026-07-01T10:00:00Z');
    `);
    const validSources = db.prepare(`SELECT source_url FROM source_contract s WHERE ${catalogSourceDetailEligibilitySql('s')} ORDER BY source_url`).all() as Array<{ source_url: string }>;
    const validReviews = db.prepare(`SELECT reviewer_id FROM review_contract r WHERE ${catalogReviewDetailEligibilitySql('r')}`).all() as Array<{ reviewer_id: string }>;
    expect(validSources.map((row) => row.source_url)).toEqual(['https://example.org#edition-1', 'https://example.org/guide', 'https://example.org?edition=1']);
    expect(validReviews.map((row) => row.reviewer_id)).toEqual(['reviewer-1', 'reviewer-2']);
  });

  it('keeps source URL import validation aligned with the former runtime detail gate', () => {
    db.exec('CREATE TABLE source_url_contract (source_url TEXT, source_title TEXT, license TEXT, source_date TEXT, region TEXT)');
    const insertSource = db.prepare("INSERT INTO source_url_contract VALUES (?, 'Guide', 'CC BY', '2026-07-01', 'US')");
    for (const url of [
      'https://example.org', 'HTTPS://EXAMPLE.ORG/guide', 'https://example.org?edition=1',
      'https://éxample.org/guide', 'https://example.org:443/guide', 'https://user@example.org/guide',
      'https://example.org./guide', 'https://example.org/guide\u00a0',
    ]) {
      db.exec('DELETE FROM source_url_contract');
      insertSource.run(url);
      const runtimeEligible = (db.prepare(`SELECT COUNT(*) AS count FROM source_url_contract s WHERE ${catalogSourceDetailEligibilitySql('s')}`).get() as { count: number }).count === 1;
      expect(runtimeEligible, url).toBe(validHttpsUrl(url));
    }
  });

  it('keeps migrated legacy rows fail-closed and installs write invalidation triggers', () => {
    const migration = readFileSync(join(process.cwd(), 'migrations/0032_catalog_publication_markers.sql'), 'utf8');
    expect(migration).not.toMatch(/UPDATE\s+(career|interview)_catalog_entries\s+SET\s+publication_valid=1/i);
    for (const trigger of [
      'career_catalog_entry_invalidate_publication',
      'interview_catalog_entry_invalidate_publication',
      'career_catalog_source_insert_invalidate',
      'career_catalog_source_update_invalidate',
      'career_catalog_source_delete_invalidate',
      'career_catalog_review_insert_invalidate',
      'career_catalog_review_update_invalidate',
      'career_catalog_review_delete_invalidate',
      'interview_catalog_source_insert_invalidate',
      'interview_catalog_source_update_invalidate',
      'interview_catalog_source_delete_invalidate',
      'interview_catalog_review_insert_invalidate',
      'interview_catalog_review_update_invalidate',
      'interview_catalog_review_delete_invalidate',
    ]) expect(migration).toContain(`CREATE TRIGGER ${trigger}`);
  });

  it('keeps each entry rebuild and publication marker in one import chunk', () => {
    const directory = mkdtempSync(join(tmpdir(), 'career-catalog-import-chunks-'));
    try {
      const build = spawnSync('npx', ['tsx', 'scripts/build-journey-catalog-sql.mts', directory], {
        cwd: process.cwd(), encoding: 'utf8',
      });
      if (build.status !== 0) throw new Error(`Catalog SQL build failed (${build.status}):\n${build.stderr || build.stdout}`);
      const files = readdirSync(directory).filter((name) => /^catalog-import-\d+\.sql$/.test(name)).sort();
      const allEntries = new Set<string>();
      for (const file of files) {
        const sqlText = readFileSync(join(directory, file), 'utf8');
        const entries = [...sqlText.matchAll(/INSERT INTO (career|interview)_catalog_entries .*? VALUES \('([^']+)'/g)]
          .map((match) => `${match[1]}:${match[2]}`);
        const markers = [...sqlText.matchAll(/UPDATE (career|interview)_catalog_entries SET publication_valid=1.*?WHERE id='([^']+)';/g)]
          .map((match) => `${match[1]}:${match[2]}`);
        expect(markers.sort()).toEqual(entries.slice().sort());
        for (const entry of entries) allEntries.add(entry);
      }
      expect(allEntries.size).toBe(84);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  it.each(['career', 'interview'] as const)('fails closed until a validated %s record is marked publishable', (kind) => {
    insert(kind, 0);
    expect(eligible(kind)).toBe(0);
    db.prepare(`UPDATE ${kind}_catalog_entries SET publication_valid=1, publication_validated_at=NULL`).run();
    expect(eligible(kind)).toBe(0);
    db.prepare(`UPDATE ${kind}_catalog_entries SET publication_validated_at='2026-07-21T10:00:00Z', publication_validation_version=0`).run();
    expect(eligible(kind)).toBe(0);
    db.prepare(`UPDATE ${kind}_catalog_entries SET publication_validation_version=1`).run();
    expect(eligible(kind)).toBe(1);
    db.prepare(`UPDATE ${kind}_catalog_entries SET status='offline', offline_at='2026-08-01'`).run();
    expect(eligible(kind)).toBe(0);
  });

  it.each([
    ['career', 'family', 'summary', 'idx_career_catalog_public_title', 'idx_career_catalog_public_slug'],
    ['interview', 'interview_type', 'intent', 'idx_interview_catalog_public_title', 'idx_interview_catalog_public_slug'],
  ] as const)('uses matching production-list and sitemap indexes for %s', (kind, group, searchable, titleIndex, slugIndex) => {
    insert(kind, 1);
    const table = `${kind}_catalog_entries`;
    const predicate = catalogPublicationEligibilitySql(kind);
    const kindFilters = kind === 'career'
      ? `AND (?='' OR e.family=?) AND (?='' OR e.content_json LIKE ?) AND (?='' OR e.content_json LIKE ?)`
      : `AND (?='' OR e.career_tags_json LIKE ?) AND (?='' OR e.competency_tags_json LIKE ?) AND (?='' OR e.interview_type=?)`;
    const optionalBinds = kind === 'career' ? ['', '', '', '%%', '', '%%'] : ['', '%%', '', '%%', '', ''];
    const plans = [
      [db.prepare(`EXPLAIN QUERY PLAN SELECT e.slug,e.title,e.${group},e.${searchable},e.version,e.reviewed_at,e.published_at FROM ${table} e WHERE ${predicate} AND (?='' OR e.title LIKE ? OR e.${searchable} LIKE ?) ${kindFilters} ORDER BY e.title LIMIT 25 OFFSET ?`).all('', '%%', '%%', ...optionalBinds, 0), titleIndex],
      [db.prepare(`EXPLAIN QUERY PLAN SELECT e.slug FROM ${table} e WHERE ${predicate} ORDER BY e.slug`).all(), slugIndex],
    ] as const;
    for (const [plan, expectedIndex] of plans) {
      const detail = (plan as Array<{ detail: string }>).map((row) => row.detail).join(' ');
      expect(detail).toContain(expectedIndex);
      expect(detail).not.toContain('USE TEMP B-TREE FOR ORDER BY');
    }
  });

  it('uses the group-title index for the private eligible interview item query', () => {
    insert('interview', 1);
    const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT e.id FROM interview_catalog_entries e WHERE ${catalogPublicationEligibilitySql('interview')} ORDER BY e.interview_type,e.title,e.id`).all() as Array<{ detail: string }>;
    const detail = plan.map((row) => row.detail).join(' ');
    expect(detail).toContain('idx_interview_catalog_public_group_title');
    expect(detail).not.toContain('USE TEMP B-TREE FOR ORDER BY');
  });

  it('executes launch-sized public consumers in Wrangler D1 with unchanged counts', () => {
    const executions = executeLaunchCorpusInWranglerD1() as Array<{ results?: Array<Record<string, unknown>> }>;
    const rows = executions.flatMap((execution) => execution.results || []);
    expect(rows).toEqual(expect.arrayContaining([
      { check_name: 'career_readiness', entries: 24, groups_count: 6 },
      { check_name: 'career_list', visible: 24 },
      { check_name: 'interview_readiness', entries: 60, groups_count: 4 },
      { check_name: 'interview_list', visible: 25 },
    ]));
  }, 30_000);

  it('still bounds public catalog pagination offsets', () => {
    for (const [rawPage, expectedOffset] of [['9007199254740991', 0], ['1001', 0], ['1000', (1000 - 1) * CATALOG_PAGE_SIZE]] as const) {
      const page = sanitizeCatalogFilters({ page: rawPage }).page;
      const offset = (page - 1) * CATALOG_PAGE_SIZE;
      expect(offset).toBe(expectedOffset);
      expect(offset).toBeLessThanOrEqual(23_976);
    }
  });
});
