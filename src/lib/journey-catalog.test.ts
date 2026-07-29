import { describe, expect, it } from 'vitest';
import {
  buildCatalogSitemapPaths,
  catalogLaunchDecision,
  resolveCatalogAvailability,
  sanitizeCatalogFilters,
  validateCatalogImport,
} from './journey-catalog';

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

  it('rejects incomplete or placeholder public content before import', () => {
    const result = validateCatalogImport('career', [{
      slug: 'placeholder-career', title: 'TBD', family: 'Technology', summary: 'Coming soon',
      version: 1, status: 'published', reviewedAt: '2026-07-29', publishedAt: '2026-07-29',
      content: {}, sources: [], reviews: [],
    }]);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/placeholder|source|review|content/i);
  });

  it('accepts only complete reviewed, rights-cleared, matching-version entries', () => {
    const result = validateCatalogImport('interview', [{
      slug: 'behavioral-impact', title: 'Describe a measurable impact', interviewType: 'behavioral',
      careerTags: ['product'], competencyTags: ['impact'], intent: 'Assess evidence and ownership.',
      structure: 'Situation, action, result, reflection.', evidencePrompts: ['What changed?'], pitfalls: ['Unsupported claims'],
      version: 2, status: 'published', reviewedAt: '2026-07-29', publishedAt: '2026-07-29',
      sources: [{ url: 'https://example.org/guide', title: 'Interview guide', license: 'CC BY 4.0', date: '2026-07-01', region: 'US' }],
      reviews: [{ reviewerId: 'reviewer-1', decision: 'approved', reviewedAt: '2026-07-29', version: 2 }],
    }]);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('includes public catalogs in sitemap only when both flag and corpus gates pass', () => {
    expect(buildCatalogSitemapPaths('career', false, { ready: true }, ['designer'])).toEqual([]);
    expect(buildCatalogSitemapPaths('career', true, { ready: false }, ['designer'])).toEqual([]);
    expect(buildCatalogSitemapPaths('career', true, { ready: true }, ['designer'])).toEqual(['/careers', '/careers/designer']);
  });
});
