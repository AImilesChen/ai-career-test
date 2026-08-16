import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getPublicCatalogEntry: vi.fn(),
  isPublicCatalogEnabled: vi.fn(() => true),
  getSession: vi.fn(),
  blogRoles: vi.fn(),
  isBlogEnabled: vi.fn(() => true),
}));
vi.mock("@/lib/server/journey-catalog", () => mocks);
vi.mock("@/lib/server/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/server/blog-auth", () => ({ blogRoles: mocks.blogRoles }));
vi.mock("@/lib/blog/contract", async (original) => ({
  ...await original<typeof import('@/lib/blog/contract')>(),
  isBlogEnabled: mocks.isBlogEnabled,
}));
vi.mock("@/lib/server/env", () => ({ env: () => ({ BLOG_ENABLED: 'true' }) }));

import { middleware } from "./middleware";

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.clearAllMocks();
  mocks.isPublicCatalogEnabled.mockReturnValue(true);
  mocks.getSession.mockResolvedValue(null);
  mocks.blogRoles.mockResolvedValue([]);
  mocks.isBlogEnabled.mockReturnValue(true);
});

describe('Blog CMS authentication return path', () => {
  it.each([
    '/admin/blog',
    '/admin/blog/posts/new',
    '/admin/blog/posts/post-1/edit?tab=review',
  ])('redirects a signed-out visitor to Google sign-in and preserves %s', async (path) => {
    const response = await middleware(new NextRequest(`https://aicareertest.work${path}`, {
      headers: { 'x-forwarded-proto': 'https' },
    }));

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location')!);
    expect(location.pathname).toBe('/api/v1/auth/google/start');
    expect(location.searchParams.get('return_to')).toBe(`https://aicareertest.work${path}`);
  });

  it('keeps the CMS fail-closed for a signed-in account without a Blog role', async () => {
    mocks.getSession.mockResolvedValue({ userId: 'user-2' });
    mocks.blogRoles.mockResolvedValue([]);

    const response = await middleware(new NextRequest('https://aicareertest.work/admin/blog', {
      headers: { 'x-forwarded-proto': 'https' },
    }));

    expect(response.status).toBe(404);
  });
});

describe("HTTPS redirect middleware", () => {
  it("permanently redirects HTTP requests while preserving the path and query", async () => {
    const request = new NextRequest("http://aicareertest.work/pricing?plan=full", {
      headers: { "x-forwarded-proto": "http" },
    });

    const response = await middleware(request);

    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(
      "https://aicareertest.work/pricing?plan=full",
    );
  });

  it("passes local HTTP development requests through", async () => {
    const request = new NextRequest("http://localhost:3107/ats-resume-checker", {
      headers: { "x-forwarded-proto": "http", host: "localhost:3107" },
    });

    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("passes HTTPS requests through", async () => {
    const request = new NextRequest("https://aicareertest.work/pricing", {
      headers: { "x-forwarded-proto": "https" },
    });

    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("public catalog list feature-flag status bridge", () => {
  it.each([
    ["career", "/careers"],
    ["interview", "/interview-prep"],
  ] as const)("returns a real 404 without a catalog read when the %s flag is off", async (kind, pagePath) => {
    mocks.isPublicCatalogEnabled.mockReturnValue(false);

    const response = await middleware(new NextRequest(`https://aicareertest.work${pagePath}`, {
      headers: { "x-forwarded-proto": "https" },
    }));

    expect(response.status).toBe(404);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("Not Found");
    expect(mocks.isPublicCatalogEnabled).toHaveBeenCalledWith(kind);
    expect(mocks.getPublicCatalogEntry).not.toHaveBeenCalled();
  });
});

describe("private workspace security headers", () => {
  it("passes private practice details to the request-time page gate with private headers", async () => {
    const response = await middleware(new NextRequest("https://aicareertest.work/workspace/interview-practice/practice_1", {
      headers: { "x-forwarded-proto": "https" },
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("passes action links to the request-time page gate with private headers", async () => {
    const response = await middleware(new NextRequest("https://aicareertest.work/workspace/action-links", {
      headers: { "x-forwarded-proto": "https" },
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("applies private headers to every gated workspace", async () => {
    for (const path of ["/workspace/interview-practice", "/workspace/action-links", "/workspace/resumes", "/workspace/cover-letters", "/workspace/mock-interviews", "/workspace/negotiations"]) {
      const response = await middleware(new NextRequest(`https://aicareertest.work${path}`, {
        headers: { "x-forwarded-proto": "https" },
      }));
      expect(response.status).toBe(200);
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    }
  });
});

describe("public catalog page replacement status bridge", () => {
  it.each([
    ["career", "/careers/old-career", "/careers/new-career"],
    ["interview", "/interview-prep/old-question", "/interview-prep/new-question"],
  ] as const)("returns the API's safe 301 for %s pages", async (kind, pagePath, location) => {
    mocks.getPublicCatalogEntry.mockResolvedValue({ availability: { status: 301, location: location.split("/").at(-1) } });

    const response = await middleware(new NextRequest(`https://aicareertest.work${pagePath}`, { headers: { "x-forwarded-proto": "https" } }));

    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(`https://aicareertest.work${location}`);
    expect(mocks.getPublicCatalogEntry).toHaveBeenCalledWith(kind, pagePath.split("/").at(-1));
  });

  it.each([
    ["career", "/careers/unsafe"],
    ["interview", "/interview-prep/unsafe"],
  ] as const)("returns 410 without Location or target data for %s pages", async (kind, pagePath) => {
    mocks.getPublicCatalogEntry.mockResolvedValue({ availability: { status: 410 } });

    const response = await middleware(new NextRequest(`https://aicareertest.work${pagePath}`, { headers: { "x-forwarded-proto": "https" } }));

    expect(response.status).toBe(410);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).toBe("Gone");
    expect(mocks.getPublicCatalogEntry).toHaveBeenCalledWith(kind, "unsafe");
  });

  it('preserves fail-closed 404 semantics when the catalog flag is off', async () => {
    mocks.getPublicCatalogEntry.mockRejectedValue({ status: 404 });

    const response = await middleware(new NextRequest("https://aicareertest.work/careers/entry", { headers: { "x-forwarded-proto": "https" } }));

    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it('returns fail-closed 503 with noindex for an incomplete published catalog page', async () => {
    mocks.getPublicCatalogEntry.mockResolvedValue({
      entry: {}, sources: [], reviews: [], relations: [], availability: { status: 503 },
    });

    const response = await middleware(new NextRequest("https://aicareertest.work/careers/incomplete", { headers: { "x-forwarded-proto": "https" } }));

    expect(response.status).toBe(503);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).not.toContain('incomplete');
  });

  it('returns fail-closed 503 with noindex for corpus readiness failures', async () => {
    mocks.getPublicCatalogEntry.mockRejectedValue({ status: 503 });

    const response = await middleware(new NextRequest("https://aicareertest.work/careers/entry", { headers: { "x-forwarded-proto": "https" } }));

    expect(response.status).toBe(503);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("location")).toBeNull();
  });
});
