import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ listPublicCatalog: vi.fn(), getPublicCatalogEntry: vi.fn() }));
vi.mock('@/lib/server/journey-catalog', () => mocks);
vi.mock('@/lib/server/journey', () => ({
  journeyResponse: (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers }),
  mapJourneyError: (error: unknown) => Response.json({ error: String(error) }, { status: 500 }),
}));

import { GET as listCareers } from './careers/route';
import { GET as getCareer } from './careers/[slug]/route';
import { GET as listInterview } from './interview-prep/route';
import { GET as getInterview } from './interview-prep/[slug]/route';

describe('four public catalog APIs', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('forwards the complete career filter contract and sets public cache headers', async () => {
    mocks.listPublicCatalog.mockResolvedValue({ items: [], filters: {}, launch: { ready: true } });
    const response = await listCareers(new Request('https://example.test/v1/public/careers?q=data&family=technology&context=remote&entry=degree&page=2'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('public');
    expect(mocks.listPublicCatalog).toHaveBeenCalledWith('career', expect.objectContaining({ q: 'data', family: 'technology', context: 'remote', entry: 'degree', page: '2' }));
  });

  it('forwards the complete interview filter contract', async () => {
    mocks.listPublicCatalog.mockResolvedValue({ items: [], filters: {}, launch: { ready: true } });
    await listInterview(new Request('https://example.test/v1/public/interview-prep?q=impact&career=product&competency=leadership&type=behavioral'));
    expect(mocks.listPublicCatalog).toHaveBeenCalledWith('interview', expect.objectContaining({ q: 'impact', career: 'product', competency: 'leadership', type: 'behavioral' }));
  });

  it.each([
    ['career', getCareer],
    ['interview', getInterview],
  ] as const)('returns source, review and relation records from the %s detail API', async (kind, handler) => {
    mocks.getPublicCatalogEntry.mockResolvedValue({ entry: { slug: 'guide' }, sources: [{ source_url: 'https://example.org' }], reviews: [{ version: 1 }], relations: [{ slug: 'related' }], availability: { status: 200 } });
    const response = await handler(new Request('https://example.test'), { params: Promise.resolve({ slug: 'guide' }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ sources: expect.any(Array), reviews: expect.any(Array), relations: expect.any(Array) }));
    expect(mocks.getPublicCatalogEntry).toHaveBeenCalledWith(kind, 'guide');
  });

  it.each([
    ['career', getCareer, '/careers/replacement'],
    ['interview', getInterview, '/interview-prep/replacement'],
  ] as const)('returns an explicit permanent replacement redirect for offline %s content', async (_kind, handler, location) => {
    mocks.getPublicCatalogEntry.mockResolvedValue({ availability: { status: 301, location: 'replacement' } });
    const response = await handler(new Request('https://example.test'), { params: Promise.resolve({ slug: 'old' }) });
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(location);
  });

  it.each([
    ['career', getCareer],
    ['interview', getInterview],
  ] as const)('returns 410 without a Location header for an invalid %s replacement', async (_kind, handler) => {
    mocks.getPublicCatalogEntry.mockResolvedValue({ availability: { status: 410 } });
    const response = await handler(new Request('https://example.test'), { params: Promise.resolve({ slug: 'old' }) });
    expect(response.status).toBe(410);
    expect(response.headers.get('location')).toBeNull();
    expect(await response.json()).toEqual({ error: { code: 'CONTENT_GONE' } });
  });
});
