import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeCatalogFilters } from '@/lib/journey-catalog';

const mocks = vi.hoisted(() => ({ listPublicCatalog: vi.fn() }));
vi.mock('@/lib/server/journey-catalog', () => mocks);
vi.mock('next/navigation', () => ({ notFound: vi.fn(() => { throw new Error('NOT_FOUND'); }) }));

import CareersPage, { generateMetadata as generateCareersMetadata } from './careers/page';
import InterviewPage, { generateMetadata as generateInterviewMetadata } from './interview-prep/page';

describe('public catalog page pagination boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listPublicCatalog.mockImplementation(async (_kind: string, input: Record<string, string | undefined>) => {
      const filters = sanitizeCatalogFilters(input);
      return { items: [], filters, page: filters.page, hasNext: false, launch: { ready: true } };
    });
  });

  it.each([
    ['career', CareersPage],
    ['interview', InterviewPage],
  ] as const)('uses the shared safe fallback for abnormal %s page input', async (kind, Page) => {
    for (const page of ['1e3', '0x10', '+1', ' 1', '9007199254740991', '1001']) {
      const element = await Page({ searchParams: Promise.resolve({ page }) });
      expect(mocks.listPublicCatalog).toHaveBeenLastCalledWith(kind, { page });
      expect(element.props.page).toBe(1);
      expect(element.props.hasNext).toBe(false);
    }
  });

  it.each([
    ['/careers', generateCareersMetadata],
    ['/interview-prep', generateInterviewMetadata],
  ] as const)('gives unfiltered pagination a self canonical for %s', async (base, generateMetadata) => {
    const first = await generateMetadata({ searchParams: Promise.resolve({}) });
    const second = await generateMetadata({ searchParams: Promise.resolve({ page: '2' }) });
    const trackedSecond = await generateMetadata({ searchParams: Promise.resolve({ page: '2', utm_source: 'newsletter' }) });

    expect(first.alternates?.canonical).toBe(base);
    expect(second.alternates?.canonical).toBe(`${base}?page=2`);
    expect(second.robots).toBeUndefined();
    expect(trackedSecond.alternates?.canonical).toBe(`${base}?page=2`);
    expect(trackedSecond.robots).toBeUndefined();
  });

  it.each([
    ['/careers', generateCareersMetadata, { q: 'developer', page: '2' }],
    ['/interview-prep', generateInterviewMetadata, { type: 'behavioral', page: '2' }],
  ] as const)('keeps filtered catalog variants out of the index for %s', async (base, generateMetadata, searchParams) => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve(searchParams) });

    expect(metadata.alternates?.canonical).toBe(base);
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it.each([
    ['career', CareersPage],
    ['interview', InterviewPage],
  ] as const)('returns not found for empty unfiltered %s pagination', async (_kind, Page) => {
    await expect(Page({ searchParams: Promise.resolve({ page: '999' }) })).rejects.toThrow('NOT_FOUND');
  });
});
