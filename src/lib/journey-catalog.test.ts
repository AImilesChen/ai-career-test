import { describe, expect, it } from 'vitest';
import {
  buildCatalogSitemapPaths,
  CATALOG_MAX_PAGE,
  CATALOG_PAGE_SIZE,
  catalogLaunchDecision,
  resolveCatalogAvailability,
  sanitizeCatalogFilters,
  validHttpsUrl,
  validateCatalogImport,
} from './journey-catalog';

function completeInterview(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'behavioral-impact', title: 'Describe a measurable impact', interviewType: 'behavioral',
    careerTags: ['product'], competencyTags: ['impact'], intent: 'Assess evidence and ownership.',
    structure: 'Situation, action, result, reflection.', evidencePrompts: ['What changed?'], pitfalls: ['Unsupported claims'],
    version: 2, status: 'published', reviewedAt: '2026-07-29', publishedAt: '2026-07-29',
    sources: [{ url: 'https://example.org/guide', title: 'Interview guide', license: 'CC BY 4.0', date: '2026-07-01', region: 'US' }],
    reviews: [{ reviewerId: 'reviewer-1', decision: 'approved', reviewedAt: '2026-07-29', version: 2 }],
    ...overrides,
  };
}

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

  it.each([
    [undefined, 1], ['', 1], ['1', 1], ['2', 2], [String(CATALOG_MAX_PAGE), CATALOG_MAX_PAGE],
    ['0', 1], ['-1', 1], ['1.5', 1], ['NaN', 1], ['Infinity', 1], ['1e3', 1], ['0x10', 1],
    ['+1', 1], [' 1', 1], ['1 ', 1], ['letters', 1], ['9007199254740991', 1],
    ['9007199254740992', 1], ['9'.repeat(200), 1], [String(CATALOG_MAX_PAGE + 1), 1],
  ] as const)('accepts only bounded canonical decimal catalog page %s', (page, expected) => {
    expect(sanitizeCatalogFilters({ page }).page).toBe(expected);
  });

  it('keeps the maximum catalog OFFSET finite, safe, and centrally derived from the 24-item page size', () => {
    const maximumOffset = (CATALOG_MAX_PAGE - 1) * CATALOG_PAGE_SIZE;
    expect(CATALOG_PAGE_SIZE).toBe(24);
    expect(Number.isSafeInteger(maximumOffset)).toBe(true);
    expect(maximumOffset).toBeLessThanOrEqual(24_000);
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
    expect(validateCatalogImport('interview', [completeInterview()])).toEqual({ valid: true, errors: [] });
  });

  it('accepts a mixed payload when at least one source and review are complete', () => {
    const sources = [
      { url: 'http://invalid.example', title: '', license: '', date: '', region: '' },
      { url: 'https://example.org/guide', title: 'Interview guide', license: 'CC BY 4.0', date: '2026-07-01', region: 'US' },
    ];
    expect(validateCatalogImport('interview', [completeInterview({ sources })]).valid).toBe(true);
    expect(validateCatalogImport('interview', [completeInterview({ sources: [completeInterview().sources[0], 7] })]).valid).toBe(true);
    expect(validateCatalogImport('interview', [completeInterview({
      reviews: [
        { reviewerId: 'reviewer-1', decision: 'approved', reviewedAt: '2026-07-29', version: 2 },
        null,
      ],
    })]).valid).toBe(true);
    expect(validateCatalogImport('interview', [completeInterview({
      reviews: [{ reviewerId: 'reviewer-1', decision: 'approved', reviewedAt: '2026-07-29T10:00:00Z', version: 2 }],
    })]).valid).toBe(true);
    expect(validateCatalogImport('interview', [completeInterview({ offlineAt: '2026-07-30' })]).valid).toBe(false);
    expect(validateCatalogImport('interview', [completeInterview({ careerTags: ['product', 'TBD'] })]).valid).toBe(false);
    expect(validateCatalogImport('interview', [completeInterview({ pitfalls: ['valid', 7] })]).valid).toBe(false);
  });

  it.each([
    ['reviewedAt', '2026-02-30'],
    ['reviewedAt', '2026-01-01garbage'],
    ['publishedAt', '2026-01-01T25:99:99Z'],
    ['publishedAt', 'not-a-date'],
    ['sources', [{ url: 'https://example.org/guide', title: 'Guide', license: 'CC BY', date: '2026-99-01', region: 'US' }]],
    ['sources', [{ url: 'https://placeholder.example/guide', title: 'Guide', license: 'CC BY', date: '2026-07-01', region: 'US' }]],
    ['sources', [{ url: 'https://?', title: 'Guide', license: 'CC BY', date: '2026-07-01', region: 'US' }]],
    ['sources', [{ url: 'https://-bad.example/guide', title: 'Guide', license: 'CC BY', date: '2026-07-01', region: 'US' }]],
    ['sources', [{ url: 'https://éxample.org/guide', title: 'Guide', license: 'CC BY', date: '2026-07-01', region: 'US' }]],
    ['sources', [{ url: 'https://example.org:443/guide', title: 'Guide', license: 'CC BY', date: '2026-07-01', region: 'US' }]],
    ['sources', [{ url: ' https://example.org/guide', title: 'Guide', license: 'CC BY', date: '2026-07-01', region: 'US' }]],
    ['sources', [{ url: 'https://example.org/guide\u00a0', title: 'Guide', license: 'CC BY', date: '2026-07-01', region: 'US' }]],
  ] as const)('rejects invalid or placeholder import field %s', (field, value) => {
    expect(validateCatalogImport('interview', [completeInterview({ [field]: value })]).valid).toBe(false);
  });

  it('accepts a valid HTTPS source URL with a query and no explicit path', () => {
    const sources = [{ url: 'https://example.org?edition=1', title: 'Guide', license: 'CC BY', date: '2026-07-01', region: 'US' }];
    expect(validateCatalogImport('interview', [completeInterview({ sources })]).valid).toBe(true);
  });

  it('preserves the former runtime placeholder substring gate at import time', () => {
    expect(validateCatalogImport('interview', [completeInterview({ intent: 'A todobox value' })]).valid).toBe(false);
  });

  it('rejects every Unicode separator previously blocked by the runtime URL gate', () => {
    const disallowed = [0x00a0, 0x1680, ...Array.from({ length: 11 }, (_, index) => 0x2000 + index), 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff];
    for (const codePoint of disallowed) {
      expect(validHttpsUrl(`https://example.org/guide${String.fromCodePoint(codePoint)}`)).toBe(false);
    }
  });

  it('includes public catalogs in sitemap only when both flag and corpus gates pass', () => {
    expect(buildCatalogSitemapPaths('career', false, { ready: true }, ['designer'])).toEqual([]);
    expect(buildCatalogSitemapPaths('career', true, { ready: false }, ['designer'])).toEqual([]);
    expect(buildCatalogSitemapPaths('career', true, { ready: true }, ['designer'])).toEqual(['/careers', '/careers/designer']);
  });
});
