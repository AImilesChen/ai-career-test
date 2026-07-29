import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JourneyError } from '@/lib/journey-contract';

const state: { flag?: string; rows: Record<string, unknown>[]; entry: Record<string, unknown> | null; sql: string[] } = {
  flag: undefined, rows: [], entry: null, sql: [],
};
const makeStatement = (sql: string) => ({
  bind: (..._values: unknown[]) => makeStatement(sql),
  first: async () => sql.includes('COUNT(*)') ? { entries: 24, groups: 6 } : state.entry,
  all: async () => ({ results: state.rows }),
});
const db = { prepare: (sql: string) => { state.sql.push(sql); return makeStatement(sql); } };

vi.mock('./env', () => ({ env: () => ({ DB: db, CAREER_CATALOG_PUBLIC_ENABLED: state.flag, INTERVIEW_CATALOG_PUBLIC_ENABLED: state.flag }) }));

import { getPublicCatalogEntry, listPublicCatalog } from './journey-catalog';

describe('public catalog D1 publication gates', () => {
  beforeEach(() => { state.flag = undefined; state.rows = []; state.entry = null; state.sql = []; });

  it('fails closed as 404 while the server flag is off', async () => {
    await expect(listPublicCatalog('career', {})).rejects.toMatchObject({ code: 'FEATURE_DISABLED', status: 404 } satisfies Partial<JourneyError>);
    expect(state.sql).toHaveLength(0);
  });

  it('requires corpus, approved matching-version review, source, publication, and online state', async () => {
    state.flag = 'true';
    await listPublicCatalog('career', {});
    const sql = state.sql.join('\n');
    expect(sql).toContain("status='published'");
    expect(sql).toContain('offline_at IS NULL');
    expect(sql).toContain('career_catalog_sources');
    expect(sql).toContain('career_catalog_reviews');
    expect(sql).toContain("decision='approved'");
    expect(sql).toContain('r.version=e.version');
  });

  it('applies the corpus gate to detail routes and includes source/review records', async () => {
    state.flag = 'true';
    state.entry = { id: 'career_1', slug: 'product-manager', status: 'published', reviewed_at: '2026-07-20', published_at: '2026-07-21', offline_at: null, replacement_slug: null, version: 2 };
    state.rows = [{ source_url: 'https://example.test/source', decision: 'approved', version: 2 }];
    const result = await getPublicCatalogEntry('career', 'product-manager');
    expect(result.availability.status).toBe(200);
    expect(state.sql[0]).toContain('COUNT(*)');
    expect(state.sql.join('\n')).toContain('career_catalog_sources');
    expect(state.sql.join('\n')).toContain('career_catalog_reviews');
  });
});