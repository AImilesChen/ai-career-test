import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JourneyError } from '@/lib/journey-contract';

const state: {
  flag?: string;
  counts: { entries: number; groups: number };
  rows: Record<string, unknown>[];
  entry: Record<string, unknown> | null;
  replacementTarget: Record<string, unknown> | null;
  targetHasSource: boolean;
  targetHasReview: boolean;
  sql: string[];
} = {
  flag: undefined,
  counts: { entries: 24, groups: 6 },
  rows: [],
  entry: null,
  replacementTarget: null,
  targetHasSource: true,
  targetHasReview: true,
  sql: [],
};

const makeStatement = (sql: string) => ({
  bind: (...values: unknown[]) => { void values; return makeStatement(sql); },
  first: async () => {
    if (sql.includes('COUNT(*)')) return state.counts;
    if (sql.includes('SELECT e.slug')) {
      const target = state.replacementTarget;
      if (!target || target.status !== 'published' || target.offline_at || target.replacement_slug || !state.targetHasSource || !state.targetHasReview) return null;
      return target;
    }
    return state.entry;
  },
  all: async () => ({ results: state.rows }),
});
const db = { prepare: (sql: string) => { state.sql.push(sql); return makeStatement(sql); } };

vi.mock('./env', () => ({
  env: () => ({ DB: db, CAREER_CATALOG_PUBLIC_ENABLED: state.flag, INTERVIEW_CATALOG_PUBLIC_ENABLED: state.flag }),
}));

import { getPublicCatalogEntry, listPublicCatalog, listSitemapCatalogSlugs } from './journey-catalog';

describe('public catalog D1 publication gates', () => {
  beforeEach(() => {
    state.flag = undefined;
    state.counts = { entries: 24, groups: 6 };
    state.rows = [];
    state.entry = null;
    state.replacementTarget = null;
    state.targetHasSource = true;
    state.targetHasReview = true;
    state.sql = [];
  });

  it('uses explicit public projections and hides reviewer identities', () => {
    const source = readFileSync(`${process.cwd()}/src/lib/server/journey-catalog.ts`, 'utf8');
    expect(source).not.toContain('SELECT *');
    expect(source).not.toContain('SELECT reviewer_id');
    expect(source).toContain('LIMIT 25 OFFSET');
    expect(source).toContain('hasNext: rows.results.length > 24');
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

  it('requires approved matching-version review and complete HTTPS source/license/date/region', async () => {
    state.flag = 'true';
    await listPublicCatalog('career', {});
    const sql = state.sql.join('\n');
    expect(sql).toContain("status='published'");
    expect(sql).toContain('offline_at IS NULL');
    expect(sql).toContain("source_url LIKE 'https://%'");
    expect(sql).toContain('source_title');
    expect(sql).toContain('source_date');
    expect(sql).toContain('license');
    expect(sql).toContain('region');
    expect(sql).toContain("decision='approved'");
    expect(sql).toContain('r.version=e.version');
  });

  it('applies the 60/4 corpus gate to the interview library', async () => {
    state.flag = 'true';
    state.counts = { entries: 60, groups: 4 };
    const result = await listPublicCatalog('interview', { type: 'behavioral' });
    expect(result.launch.ready).toBe(true);
    expect(state.sql.join('\n')).toContain('interview_catalog_sources');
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
    expect(targetSql).toContain("source_url LIKE 'https://%'");
    expect(targetSql).toContain("decision='approved'");
    expect(targetSql).toContain('r.version=e.version');
  });

  it.each([
    ['missing target', 'missing-entry', null, true, true],
    ['self reference', 'old-entry', { slug: 'old-entry', status: 'published', offline_at: null, replacement_slug: null }, true, true],
    ['invalid slug', '../private', { slug: '../private', status: 'published', offline_at: null, replacement_slug: null }, true, true],
    ['draft target', 'draft-entry', { slug: 'draft-entry', status: 'draft', offline_at: null, replacement_slug: null }, true, true],
    ['offline target', 'offline-entry', { slug: 'offline-entry', status: 'offline', offline_at: '2026-07-28', replacement_slug: null }, true, true],
    ['target missing a complete HTTPS source', 'no-source-entry', { slug: 'no-source-entry', status: 'published', offline_at: null, replacement_slug: null }, false, true],
    ['target missing an approved current-version review', 'no-review-entry', { slug: 'no-review-entry', status: 'published', offline_at: null, replacement_slug: null }, true, false],
    ['replacement chain or cycle', 'replacement-entry', { slug: 'replacement-entry', status: 'published', offline_at: null, replacement_slug: 'old-entry' }, true, true],
  ] as const)('returns 410 without exposing target data for an offline entry with %s', async (_case, replacementSlug, replacementTarget, targetHasSource, targetHasReview) => {
    state.flag = 'true';
    state.entry = { id: 'career_old', slug: 'old-entry', status: 'offline', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: '2026-07-28', replacement_slug: replacementSlug, version: 1 };
    state.replacementTarget = replacementTarget;
    state.targetHasSource = targetHasSource;
    state.targetHasReview = targetHasReview;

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
