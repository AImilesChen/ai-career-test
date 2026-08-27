import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JourneyError } from '@/lib/journey-contract';

const state: {
  flag?: string;
  counts: { entries: number; groups: number };
  rows: Record<string, unknown>[];
  entry: Record<string, unknown> | null;
  replacementTarget: Record<string, unknown> | null;
  targetPublicationValid: boolean;
  entryEligible: boolean;
  sql: string[];
  binds: unknown[][];
} = {
  flag: undefined,
  counts: { entries: 24, groups: 6 },
  rows: [],
  entry: null,
  replacementTarget: null,
  targetPublicationValid: true,
  entryEligible: true,
  sql: [],
  binds: [],
};

const makeStatement = (sql: string) => ({
  bind: (...values: unknown[]) => { state.binds.push(values); return makeStatement(sql); },
  first: async () => {
    if (sql.includes('COUNT(*)')) return state.counts;
    if (sql.includes('SELECT e.slug')) {
      const target = state.replacementTarget;
      if (!target || target.status !== 'published' || target.offline_at || target.replacement_slug || !state.targetPublicationValid) return null;
      return target;
    }
    if (sql.includes('SELECT 1 AS eligible')) return state.entryEligible ? { eligible: 1 } : null;
    return state.entry;
  },
  all: async () => ({ results: state.rows }),
});
const db = { prepare: (sql: string) => { state.sql.push(sql); return makeStatement(sql); } };

vi.mock('./env', () => ({
  env: () => ({ DB: db, CAREER_CATALOG_PUBLIC_ENABLED: state.flag, INTERVIEW_CATALOG_PUBLIC_ENABLED: state.flag }),
}));

import { catalogPublicationEligibilitySql, getPublicCatalogEntry, listEligibleInterviewCatalogItems, listPublicCatalog, listSitemapCatalogSlugs } from './journey-catalog';

describe('public catalog D1 publication gates', () => {
  beforeEach(() => {
    state.flag = undefined;
    state.counts = { entries: 24, groups: 6 };
    state.rows = [];
    state.entry = null;
    state.replacementTarget = null;
    state.targetPublicationValid = true;
    state.entryEligible = true;
    state.sql = [];
    state.binds = [];
  });

  it('uses explicit public projections and hides reviewer identities', () => {
    const source = readFileSync(`${process.cwd()}/src/lib/server/journey-catalog.ts`, 'utf8');
    expect(source).not.toContain('SELECT *');
    expect(source).not.toContain('SELECT reviewer_id');
    expect(source).toContain('LIMIT 25 OFFSET');
    expect(source).toContain('hasNext: rows.results.length > CATALOG_PAGE_SIZE');
  });

  it.each(['career', 'interview'] as const)('uses an indexed prevalidated marker instead of revalidating %s content on every public read', async (kind) => {
    state.flag = 'true';
    state.counts = kind === 'career' ? { entries: 24, groups: 6 } : { entries: 60, groups: 4 };

    await listPublicCatalog(kind, {});
    await listSitemapCatalogSlugs(kind);

    const sql = state.sql.join('\n');
    const predicate = catalogPublicationEligibilitySql(kind, 'e');
    expect(predicate).toContain('e.publication_validation_version=1');
    expect(predicate).toContain('e.publication_valid=1');
    expect(predicate).toContain('e.publication_validated_at IS NOT NULL');
    expect(sql).toContain('e.publication_valid=1');
    for (const expensiveFragment of ['json_each', 'json_valid', 'strftime', 'WITH RECURSIVE', 'placeholder.value', "LIKE 'https://%'"]) {
      expect(sql).not.toContain(expensiveFragment);
    }
  });

  it('fails closed as 404 while the server flag is off without querying D1', async () => {
    await expect(listPublicCatalog('career', {})).rejects.toMatchObject({ code: 'FEATURE_DISABLED', status: 404 } satisfies Partial<JourneyError>);
    expect(state.sql).toHaveLength(0);
  });

  it('fails as 503 when a flag is accidentally enabled before the full corpus exists', async () => {
    state.flag = 'true';
    state.counts = { entries: 23, groups: 6 };
    await expect(listPublicCatalog('career', {})).rejects.toMatchObject({ code: 'CONTENT_NOT_READY', status: 503 } satisfies Partial<JourneyError>);
    state.counts = { entries: 60, groups: 3 };
    await expect(listPublicCatalog('interview', {})).rejects.toMatchObject({ code: 'CONTENT_NOT_READY', status: 503 } satisfies Partial<JourneyError>);
  });

  it('lists every prevalidated interview item for the private Growth library without a hot-path deep scan', async () => {
    state.rows = Array.from({ length: 60 }, (_, index) => ({ id: `interview_${index}`, version: 1 }));
    const rows = await listEligibleInterviewCatalogItems(db as unknown as Parameters<typeof listEligibleInterviewCatalogItems>[0]);
    expect(rows).toHaveLength(60);
    const sql = state.sql.at(-1) || '';
    expect(sql).toContain('FROM interview_catalog_entries e');
    expect(sql).toContain('e.publication_valid=1');
    expect(sql).toContain("e.status='published'");
    expect(sql).not.toContain('json_each');
    expect(sql).not.toContain('strftime');
    expect(sql).not.toContain('LIMIT');
  });

  it('requires the indexed publication marker and basic availability state', async () => {
    state.flag = 'true';
    await listPublicCatalog('career', {});
    const sql = state.sql.join('\n');
    expect(sql).toContain('publication_valid=1');
    expect(sql).toContain("status='published'");
    expect(sql).toContain('offline_at IS NULL');
    expect(sql).not.toContain('json_valid');
    expect(sql).not.toContain('WITH RECURSIVE');
  });

  it.each([
    ['career', { id: 'career_bad', slug: 'bad-career', title: 'Secret body', family: '', summary: 'Secret summary', content_json: '{bad', status: 'published', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: null, replacement_slug: null, version: 1 }],
    ['interview', { id: 'interview_bad', slug: 'bad-interview', title: 'Secret prompt', interview_type: 'behavioral', career_tags_json: '[]', competency_tags_json: '[]', intent: 'Secret intent', structure: 'TBD', evidence_prompts_json: '{bad', pitfalls_json: '[]', status: 'published', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: null, replacement_slug: null, version: 1 }],
  ] as const)('returns a redacted 503 result for a published but runtime-incomplete %s detail', async (kind, entry) => {
    state.flag = 'true';
    state.counts = kind === 'career' ? { entries: 24, groups: 6 } : { entries: 60, groups: 4 };
    state.entry = entry;
    state.entryEligible = false;

    const result = await getPublicCatalogEntry(kind, String(entry.slug));

    expect(result).toEqual(expect.objectContaining({ entry: {}, sources: [], reviews: [], relations: [], availability: { status: 503 } }));
    expect(JSON.stringify(result)).not.toContain('Secret');
  });

  it('applies the 60/4 corpus gate to the interview library', async () => {
    state.flag = 'true';
    state.counts = { entries: 60, groups: 4 };
    const result = await listPublicCatalog('interview', { type: 'behavioral' });
    expect(result.launch.ready).toBe(true);
    expect(state.sql.join('\n')).toContain('publication_valid=1');
  });

  it.each(['career', 'interview'] as const)('bounds the %s catalog OFFSET for invalid and maximum pages', async (kind) => {
    state.flag = 'true';
    state.counts = kind === 'career' ? { entries: 24, groups: 6 } : { entries: 60, groups: 4 };

    const invalid = await listPublicCatalog(kind, { page: '9007199254740991' });
    expect(invalid.page).toBe(1);
    expect(state.binds.at(-1)?.at(-1)).toBe(0);

    const maximum = await listPublicCatalog(kind, { page: '1000' });
    expect(maximum.page).toBe(1000);
    expect(state.binds.at(-1)?.at(-1)).toBe(23_976);
  });

  it('applies corpus gate to details and returns source/review/relation records', async () => {
    state.flag = 'true';
    state.entry = { id: 'career_1', slug: 'product-manager', status: 'published', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: null, replacement_slug: null, version: 2 };
    state.rows = [{ source_url: 'https://example.test/source', source_title: 'Source', license: 'CC BY 4.0', source_date: '2026-07-01', region: 'US', decision: 'approved', version: 2 }];
    const result = await getPublicCatalogEntry('career', 'product-manager');
    expect(result.availability.status).toBe(200);
    expect(result.sources).toHaveLength(1);
    expect(result.reviews).toHaveLength(1);
    expect(state.sql[0]).toContain('COUNT(*)');
  });

  it('exposes an opaque interview practice reference without exposing the generic database id', async () => {
    state.flag = 'true';
    state.counts = { entries: 60, groups: 4 };
    state.entry = { id: 'interview_1', slug: 'behavioral-example', status: 'published', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: null, replacement_slug: null, version: 2 };
    state.rows = [{ source_url: 'https://example.test/source', source_title: 'Source', license: 'CC BY 4.0', source_date: '2026-07-01', region: 'US', decision: 'approved', version: 2 }];

    const result = await getPublicCatalogEntry('interview', 'behavioral-example');

    expect(result.availability.status).toBe(200);
    expect(result.entry).toHaveProperty('practice_item_id', 'interview_1');
    expect(result.entry).not.toHaveProperty('id');
  });

  it.each(['career', 'interview'] as const)('redirects an offline %s entry only to a direct publishable replacement', async (kind) => {
    state.flag = 'true';
    state.counts = kind === 'career' ? { entries: 24, groups: 6 } : { entries: 60, groups: 4 };
    state.entry = { id: `${kind}_old`, slug: 'old-entry', status: 'offline', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: '2026-07-28', replacement_slug: 'new-entry', version: 1 };
    state.replacementTarget = { slug: 'new-entry', status: 'published', reviewed_at: '2026-07-27', published_at: '2026-07-27', offline_at: null, replacement_slug: null, version: 3 };

    const result = await getPublicCatalogEntry(kind, 'old-entry');

    expect(result.availability).toEqual({ status: 301, location: 'new-entry' });
    const targetSql = state.sql.find((sql) => sql.includes('SELECT e.slug')) || '';
    expect(targetSql).toContain("e.status='published'");
    expect(targetSql).toContain('e.offline_at IS NULL');
    expect(targetSql).toContain('e.replacement_slug IS NULL');
    expect(targetSql).toContain('e.publication_valid=1');
    expect(targetSql).not.toContain('json_each');
  });

  it.each([
    ['missing target', 'missing-entry', null, true],
    ['self reference', 'old-entry', { slug: 'old-entry', status: 'published', offline_at: null, replacement_slug: null }, true],
    ['invalid slug', '../private', { slug: '../private', status: 'published', offline_at: null, replacement_slug: null }, true],
    ['draft target', 'draft-entry', { slug: 'draft-entry', status: 'draft', offline_at: null, replacement_slug: null }, true],
    ['offline target', 'offline-entry', { slug: 'offline-entry', status: 'offline', offline_at: '2026-07-28', replacement_slug: null }, true],
    ['unvalidated target', 'unvalidated-entry', { slug: 'unvalidated-entry', status: 'published', offline_at: null, replacement_slug: null }, false],
    ['replacement chain or cycle', 'replacement-entry', { slug: 'replacement-entry', status: 'published', offline_at: null, replacement_slug: 'old-entry' }, true],
  ] as const)('returns 410 without exposing target data for an offline entry with %s', async (_case, replacementSlug, replacementTarget, targetPublicationValid) => {
    state.flag = 'true';
    state.entry = { id: 'career_old', slug: 'old-entry', status: 'offline', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: '2026-07-28', replacement_slug: replacementSlug, version: 1 };
    state.replacementTarget = replacementTarget;
    state.targetPublicationValid = targetPublicationValid;

    const result = await getPublicCatalogEntry('career', 'old-entry');

    expect(result.availability).toEqual({ status: 410 });
    expect(result.sources).toEqual([]);
    expect(result.reviews).toEqual([]);
    expect(result.relations).toEqual([]);
    expect(result.entry).not.toHaveProperty('replacement_slug');
  });

  it('keeps a published detail at 200, an offline entry without replacement at 410, and flag-off detail at 404', async () => {
    state.flag = 'true';
    state.entry = { id: 'career_1', slug: 'product-manager', status: 'published', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: null, replacement_slug: null, version: 2 };
    state.rows = [{ source_url: 'https://example.test/source', source_title: 'Source', license: 'CC BY 4.0', source_date: '2026-07-01', region: 'US', decision: 'approved', version: 2 }];
    expect((await getPublicCatalogEntry('career', 'product-manager')).availability.status).toBe(200);

    state.entry = { id: 'career_old', slug: 'old-entry', status: 'offline', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: '2026-07-28', replacement_slug: null, version: 1 };
    state.rows = [];
    expect((await getPublicCatalogEntry('career', 'old-entry')).availability.status).toBe(410);

    state.flag = undefined;
    await expect(getPublicCatalogEntry('career', 'product-manager')).rejects.toMatchObject({ code: 'FEATURE_DISABLED', status: 404 });
  });

  it('excludes catalog sitemap paths unless flag and launch corpus pass', async () => {
    await expect(listSitemapCatalogSlugs('career')).rejects.toMatchObject({ code: 'FEATURE_DISABLED' });
    state.flag = 'true';
    state.rows = [{ slug: 'data-analyst' }];
    expect(await listSitemapCatalogSlugs('career')).toEqual(['/careers', '/careers/data-analyst']);
  });
});
