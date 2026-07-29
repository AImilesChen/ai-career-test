import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JourneyError } from '@/lib/journey-contract';

const state: {
  flag?: string;
  counts: { entries: number; groups: number };
  rows: Record<string, unknown>[];
  entry: Record<string, unknown> | null;
  sql: string[];
} = { flag: undefined, counts: { entries: 24, groups: 6 }, rows: [], entry: null, sql: [] };

const makeStatement = (sql: string) => ({
  bind: (...values: unknown[]) => { void values; return makeStatement(sql); },
  first: async () => sql.includes('COUNT(*)') ? state.counts : state.entry,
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

  it('excludes catalog sitemap paths unless flag and launch corpus pass', async () => {
    await expect(listSitemapCatalogSlugs('career')).rejects.toMatchObject({ code: 'FEATURE_DISABLED' });
    state.flag = 'true';
    state.rows = [{ slug: 'data-analyst' }];
    expect(await listSitemapCatalogSlugs('career')).toEqual(['/careers', '/careers/data-analyst']);
  });
});
