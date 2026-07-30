import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { catalogPublicationEligibilitySql } from './journey-catalog';
import { CATALOG_PAGE_SIZE, sanitizeCatalogFilters, type CatalogKind } from '@/lib/journey-catalog';

type Mutation = { sql: string; value?: string | number | null };

let db: DatabaseSync;

function createCatalogTables() {
  db.exec(`
    CREATE TABLE career_catalog_entries (
      id TEXT, slug TEXT, title TEXT, family TEXT, summary TEXT, content_json TEXT, region TEXT,
      status TEXT, reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER
    );
    CREATE TABLE career_catalog_sources (
      id TEXT, entry_id TEXT, source_url TEXT, source_title TEXT, license TEXT, source_date TEXT, region TEXT
    );
    CREATE TABLE career_catalog_reviews (
      id TEXT, entry_id TEXT, reviewer_id TEXT, decision TEXT, reviewed_at TEXT, version INTEGER
    );
    CREATE TABLE interview_catalog_entries (
      id TEXT, slug TEXT, title TEXT, interview_type TEXT, career_tags_json TEXT, competency_tags_json TEXT,
      intent TEXT, structure TEXT, evidence_prompts_json TEXT, pitfalls_json TEXT, status TEXT,
      reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER
    );
    CREATE TABLE interview_catalog_sources (
      id TEXT, entry_id TEXT, source_url TEXT, source_title TEXT, license TEXT, source_date TEXT, region TEXT
    );
    CREATE TABLE interview_catalog_reviews (
      id TEXT, entry_id TEXT, reviewer_id TEXT, decision TEXT, reviewed_at TEXT, version INTEGER
    );
  `);
}

function seed(kind: CatalogKind) {
  const id = `${kind}_valid`;
  if (kind === 'career') {
    db.prepare(`INSERT INTO career_catalog_entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id, 'product-manager', 'Product Manager', 'Technology', 'Build useful products.',
      JSON.stringify({ tasks: ['Discovery'], skills: ['Communication'] }), 'US', 'published',
      '2026-07-20', '2026-07-21T10:00:00Z', null, null, 2,
    );
  } else {
    db.prepare(`INSERT INTO interview_catalog_entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id, 'behavioral-impact', 'Describe measurable impact', 'behavioral', JSON.stringify(['product']),
      JSON.stringify(['impact']), 'Assess evidence and ownership.', 'Situation, action, result, reflection.',
      JSON.stringify(['What changed?']), JSON.stringify(['Unsupported claims']), 'published',
      '2026-07-20', '2026-07-21T10:00:00Z', null, null, 2,
    );
  }
  db.prepare(`INSERT INTO ${kind}_catalog_sources VALUES (?,?,?,?,?,?,?)`).run(
    `${id}_source`, id, 'https://example.org/guide', 'Public guide', 'CC BY 4.0', '2026-07-01', 'US',
  );
  db.prepare(`INSERT INTO ${kind}_catalog_reviews VALUES (?,?,?,?,?,?)`).run(
    `${id}_review`, id, 'reviewer-1', 'approved', '2026-07-20', 2,
  );
}

function eligible(kind: CatalogKind): number {
  const predicate = catalogPublicationEligibilitySql(kind);
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${kind}_catalog_entries e WHERE ${predicate}`).get() as { count: number };
  return row.count;
}

function mutate({ sql, value }: Mutation) {
  if (value === undefined) db.exec(sql);
  else db.prepare(sql).run(value);
}

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  createCatalogTables();
});
afterEach(() => db.close());

describe('runtime catalog publication predicate against real SQLite JSON/date semantics', () => {
  it('executes only bounded OFFSET values against real SQLite', () => {
    const query = db.prepare(`WITH RECURSIVE numbers(value) AS (
      SELECT 1 UNION ALL SELECT value + 1 FROM numbers WHERE value < 24001
    ) SELECT value FROM numbers ORDER BY value LIMIT 1 OFFSET ?`);

    for (const [rawPage, expectedValue] of [['9007199254740991', 1], ['1001', 1], ['1000', 23_977]] as const) {
      const page = sanitizeCatalogFilters({ page: rawPage }).page;
      const offset = (page - 1) * CATALOG_PAGE_SIZE;
      expect(Number.isSafeInteger(offset)).toBe(true);
      expect(offset).toBeLessThanOrEqual(23_976);
      expect((query.get(offset) as { value: number }).value).toBe(expectedValue);
    }
  });

  it.each(['career', 'interview'] as const)('accepts one fully complete %s entry', (kind) => {
    seed(kind);
    expect(eligible(kind)).toBe(1);
  });

  it.each(['career', 'interview'] as const)('accepts a valid HTTPS source URL with a query and no explicit path for %s', (kind) => {
    seed(kind);
    db.prepare(`UPDATE ${kind}_catalog_sources SET source_url=? WHERE entry_id=?`)
      .run('https://example.org?edition=1', `${kind}_valid`);
    expect(eligible(kind)).toBe(1);
  });

  it.each(['career', 'interview'] as const)('rejects every incomplete shared public field, source, and review for %s', (kind) => {
    const id = `${kind}_valid`;
    const entryTable = `${kind}_catalog_entries`;
    const sourceTable = `${kind}_catalog_sources`;
    const reviewTable = `${kind}_catalog_reviews`;
    const cases: Mutation[] = [
      { sql: `UPDATE ${entryTable} SET slug=? WHERE id='${id}'`, value: '../private' },
      { sql: `UPDATE ${entryTable} SET title=? WHERE id='${id}'`, value: 'TBD' },
      { sql: `UPDATE ${entryTable} SET status=? WHERE id='${id}'`, value: 'draft' },
      { sql: `UPDATE ${entryTable} SET version=? WHERE id='${id}'`, value: 0 },
      { sql: `UPDATE ${entryTable} SET version=? WHERE id='${id}'`, value: 1.5 },
      { sql: `UPDATE ${entryTable} SET reviewed_at=? WHERE id='${id}'`, value: '2026-02-30' },
      { sql: `UPDATE ${entryTable} SET reviewed_at=? WHERE id='${id}'`, value: '2026-01-01garbage' },
      { sql: `UPDATE ${entryTable} SET published_at=? WHERE id='${id}'`, value: '2026-01-01T25:99:99Z' },
      { sql: `UPDATE ${entryTable} SET published_at=? WHERE id='${id}'`, value: 'not-a-date' },
      { sql: `UPDATE ${entryTable} SET offline_at=? WHERE id='${id}'`, value: '2026-07-29' },
      { sql: `UPDATE ${sourceTable} SET source_url=? WHERE entry_id='${id}'`, value: 'http://example.org' },
      { sql: `UPDATE ${sourceTable} SET source_url=? WHERE entry_id='${id}'`, value: 'https://example.org/bad path' },
      { sql: `UPDATE ${sourceTable} SET source_url=? WHERE entry_id='${id}'`, value: 'https://placeholder.example/guide' },
      { sql: `UPDATE ${sourceTable} SET source_url=? WHERE entry_id='${id}'`, value: 'https://?' },
      { sql: `UPDATE ${sourceTable} SET source_url=? WHERE entry_id='${id}'`, value: 'https://-bad.example/guide' },
      { sql: `UPDATE ${sourceTable} SET source_title=? WHERE entry_id='${id}'`, value: 'Placeholder' },
      { sql: `UPDATE ${sourceTable} SET license=? WHERE entry_id='${id}'`, value: '' },
      { sql: `UPDATE ${sourceTable} SET source_date=? WHERE entry_id='${id}'`, value: '2026-99-01' },
      { sql: `UPDATE ${sourceTable} SET region=? WHERE entry_id='${id}'`, value: 'Coming soon' },
      { sql: `UPDATE ${reviewTable} SET reviewer_id=? WHERE entry_id='${id}'`, value: 'TBD' },
      { sql: `UPDATE ${reviewTable} SET decision=? WHERE entry_id='${id}'`, value: 'rejected' },
      { sql: `UPDATE ${reviewTable} SET reviewed_at=? WHERE entry_id='${id}'`, value: 'bad-date' },
      { sql: `UPDATE ${reviewTable} SET version=? WHERE entry_id='${id}'`, value: 1 },
    ];

    for (const dirty of cases) {
      db.exec('SAVEPOINT dirty');
      seed(kind);
      mutate(dirty);
      expect(eligible(kind), dirty.sql).toBe(0);
      db.exec('ROLLBACK TO dirty; RELEASE dirty');
    }
  });

  it.each([
    ['family', ''],
    ['summary', 'Sample content'],
    ['content_json', '{bad'],
    ['content_json', '[]'],
    ['content_json', '{}'],
    ['content_json', '{"tasks":["TODO"]}'],
  ] as const)('rejects incomplete career %s content', (column, value) => {
    seed('career');
    db.prepare(`UPDATE career_catalog_entries SET ${column}=?`).run(value);
    expect(eligible('career')).toBe(0);
  });

  it.each([
    ['interview_type', 'unknown'],
    ['career_tags_json', '{bad'],
    ['career_tags_json', '{}'],
    ['career_tags_json', '[]'],
    ['career_tags_json', '["product",7]'],
    ['competency_tags_json', '["placeholder"]'],
    ['intent', 'Coming soon'],
    ['structure', ''],
    ['evidence_prompts_json', '{bad'],
    ['evidence_prompts_json', '[]'],
    ['evidence_prompts_json', '["TBD"]'],
    ['pitfalls_json', '{}'],
    ['pitfalls_json', '[""]'],
  ] as const)('rejects incomplete interview %s content', (column, value) => {
    seed('interview');
    db.prepare(`UPDATE interview_catalog_entries SET ${column}=?`).run(value);
    expect(eligible('interview')).toBe(0);
  });
});
