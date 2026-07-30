import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getPublicCatalogEntry: vi.fn(),
  isPublicCatalogEnabled: vi.fn(() => true),
  publicJourneyEnabled: vi.fn((_flag: string) => false),
}));
vi.mock("@/lib/server/journey-catalog", () => mocks);
vi.mock("@/lib/server/journey", () => ({ publicJourneyEnabled: mocks.publicJourneyEnabled }));

import { middleware } from "./middleware";

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.clearAllMocks();
  mocks.isPublicCatalogEnabled.mockReturnValue(true);
  mocks.publicJourneyEnabled.mockReturnValue(false);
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

describe("private workspace feature flags", () => {
  it("fails closed with private anti-cache/index/referrer headers when private practice is off", async () => {
    const response = await middleware(new NextRequest("https://aicareertest.work/workspace/interview-practice/practice_1", {
      headers: { "x-forwarded-proto": "https" },
    }));
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(mocks.publicJourneyEnabled).toHaveBeenCalledWith("PRIVATE_INTERVIEW_PRACTICE_ENABLED");
  });

  it("requires both private-practice and task-link flags for action links", async () => {
    mocks.publicJourneyEnabled.mockImplementation((flag: string) => flag === "PRIVATE_INTERVIEW_PRACTICE_ENABLED");
    const response = await middleware(new NextRequest("https://aicareertest.work/workspace/action-links", {
      headers: { "x-forwarded-proto": "https" },
    }));
    expect(response.status).toBe(404);
    expect(mocks.publicJourneyEnabled).toHaveBeenCalledWith("JOURNEY_TASK_LINKS_ENABLED");
  });

  it("allows each private workspace only when its full flag contract is on", async () => {
    mocks.publicJourneyEnabled.mockReturnValue(true);
    for (const path of ["/workspace/interview-practice", "/workspace/action-links"]) {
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
