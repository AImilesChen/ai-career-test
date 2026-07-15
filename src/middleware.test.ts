import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { middleware } from "./middleware";

describe("HTTPS redirect middleware", () => {
  it("permanently redirects HTTP requests while preserving the path and query", () => {
    const request = new NextRequest("http://aicareertest.work/pricing?plan=full", {
      headers: { "x-forwarded-proto": "http" },
    });

    const response = middleware(request);

    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(
      "https://aicareertest.work/pricing?plan=full",
    );
  });

  it("passes HTTPS requests through", () => {
    const request = new NextRequest("https://aicareertest.work/pricing", {
      headers: { "x-forwarded-proto": "https" },
    });

    const response = middleware(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
