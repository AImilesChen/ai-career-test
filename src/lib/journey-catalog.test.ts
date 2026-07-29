import { describe, expect, it } from 'vitest';
import { catalogLaunchDecision, resolveCatalogAvailability, sanitizeCatalogFilters } from './journey-catalog';

describe('R3 public catalog contract', () => {
  it('requires 24 careers across 6 families before launch', () => {
    expect(catalogLaunchDecision('career', 24, 6)).toEqual({ ready: true, minimumEntries: 24, minimumGroups: 6 });
    expect(catalogLaunchDecision('career', 23, 6).ready).toBe(false);
    expect(catalogLaunchDecision('career', 24, 5).ready).toBe(false);
  });
  it('requires 60 interview entries across 4 groups before launch', () => {
    expect(catalogLaunchDecision('interview', 60, 4).ready).toBe(true);
    expect(catalogLaunchDecision('interview', 59, 4).ready).toBe(false);
    expect(catalogLaunchDecision('interview', 60, 3).ready).toBe(false);
  });
  it('serves only reviewed, published, online details and has explicit offline outcomes', () => {
    expect(resolveCatalogAvailability({ status: 'published', reviewedAt: '2026-07-20', publishedAt: '2026-07-21', offlineAt: null, replacementSlug: null })).toEqual({ status: 200 });
    expect(resolveCatalogAvailability({ status: 'offline', reviewedAt: '2026-07-20', publishedAt: '2026-07-21', offlineAt: '2026-07-28', replacementSlug: 'replacement' })).toEqual({ status: 301, location: 'replacement' });
    expect(resolveCatalogAvailability({ status: 'offline', reviewedAt: '2026-07-20', publishedAt: '2026-07-21', offlineAt: '2026-07-28', replacementSlug: null })).toEqual({ status: 410 });
    expect(resolveCatalogAvailability({ status: 'draft', reviewedAt: null, publishedAt: null, offlineAt: null, replacementSlug: null })).toEqual({ status: 503 });
  });
  it('bounds search and filters', () => {
    expect(sanitizeCatalogFilters({ q: '  product manager  ', family: 'tech', context: 'hybrid', entry: 'degree', page: '2' }))
      .toEqual({ q: 'product manager', family: 'tech', context: 'hybrid', entry: 'degree', career: '', competency: '', type: '', page: 2 });
    expect(sanitizeCatalogFilters({ q: 'x'.repeat(101), competency: 'x'.repeat(81), page: '-1' }))
      .toEqual({ q: '', family: '', context: '', entry: '', career: '', competency: '', type: '', page: 1 });
  });
});
