import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeCatalogFilters } from '@/lib/journey-catalog';

const mocks = vi.hoisted(() => ({ listPublicCatalog: vi.fn() }));
vi.mock('@/lib/server/journey-catalog', () => mocks);
vi.mock('next/navigation', () => ({ notFound: vi.fn(() => { throw new Error('NOT_FOUND'); }) }));

import CareersPage from './careers/page';
import InterviewPage from './interview-prep/page';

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
});
