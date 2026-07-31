import { NextRequest, NextResponse } from "next/server";
import { getPublicCatalogEntry, isPublicCatalogEnabled } from "@/lib/server/journey-catalog";
import type { CatalogKind } from "@/lib/journey-catalog";
import { publicJourneyEnabled } from "@/lib/server/journey";

const PUBLIC_CATALOG_DETAIL = /^\/(careers|interview-prep)\/([a-z0-9][a-z0-9-]{0,79})$/;

function catalogDetail(pathname: string): { kind: CatalogKind; slug: string; basePath: string } | null {
  const match = PUBLIC_CATALOG_DETAIL.exec(pathname);
  if (!match) return null;
  const [, catalog, slug] = match;
  return { kind: catalog === "careers" ? "career" : "interview", slug, basePath: `/${catalog}` };
}

function goneResponse(): Response {
  return new Response("Gone", {
    status: 410,
    headers: { "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex, nofollow" },
  });
}

function notFoundResponse(): Response {
  return new Response("Not Found", {
    status: 404,
    headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" },
  });
}

function unavailableResponse(): Response {
  return new Response("Content Unavailable", {
    status: 503,
    headers: { "Cache-Control": "no-store", "Retry-After": "3600", "X-Robots-Tag": "noindex, nofollow" },
  });
}

async function catalogReplacementResponse(request: NextRequest): Promise<Response | null> {
  const detail = catalogDetail(request.nextUrl.pathname);
  if (!detail) return null;

  try {
    const result = await getPublicCatalogEntry(detail.kind, detail.slug);
    if (result.availability.status === 410) return goneResponse();
    if (result.availability.status === 503) return unavailableResponse();
    if (result.availability.status !== 301) return null;

    const replacementSlug = result.availability.location || "";
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(replacementSlug)) return goneResponse();
    return NextResponse.redirect(new URL(`${detail.basePath}/${replacementSlug}`, request.url), 301);
  } catch (error) {
    if (error && typeof error === "object" && "status" in error && error.status === 404) return notFoundResponse();
    if (error && typeof error === "object" && "status" in error && error.status === 503) return unavailableResponse();
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const hostname = request.nextUrl.hostname;
  const isLocalDevelopment = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  const isHttp = forwardedProto === "http" || request.nextUrl.protocol === "http:";

  if (isHttp && !isLocalDevelopment) {
    const secureUrl = request.nextUrl.clone();
    secureUrl.protocol = "https:";
    return NextResponse.redirect(secureUrl, 308);
  }

  const catalogListKind: CatalogKind | null = request.nextUrl.pathname === "/careers"
    ? "career"
    : request.nextUrl.pathname === "/interview-prep"
      ? "interview"
      : null;
  if (catalogListKind && !isPublicCatalogEnabled(catalogListKind)) return notFoundResponse();

  const privatePracticeWorkspace = request.nextUrl.pathname.startsWith('/workspace/interview-practice');
  const actionLinksWorkspace = request.nextUrl.pathname.startsWith('/workspace/action-links');
  const resumeBuilderWorkspace = request.nextUrl.pathname.startsWith('/workspace/resumes');
  const coverLetterWorkspace = request.nextUrl.pathname.startsWith('/workspace/cover-letters');
  const mockInterviewWorkspace = request.nextUrl.pathname.startsWith('/workspace/mock-interviews');
  const negotiationWorkspace = request.nextUrl.pathname.startsWith('/workspace/negotiations');
  if (privatePracticeWorkspace && !publicJourneyEnabled('PRIVATE_INTERVIEW_PRACTICE_ENABLED')) return notFoundResponse();
  if (actionLinksWorkspace && (!publicJourneyEnabled('PRIVATE_INTERVIEW_PRACTICE_ENABLED') || !publicJourneyEnabled('JOURNEY_TASK_LINKS_ENABLED'))) return notFoundResponse();
  if (resumeBuilderWorkspace && !publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')) return notFoundResponse();
  if (coverLetterWorkspace && !publicJourneyEnabled('COVER_LETTER_BUILDER_ENABLED')) return notFoundResponse();
  if (mockInterviewWorkspace && !publicJourneyEnabled('TEXT_MOCK_INTERVIEW_ENABLED')) return notFoundResponse();
  if (negotiationWorkspace && !publicJourneyEnabled('NEGOTIATION_PLANNER_ENABLED')) return notFoundResponse();
  if (privatePracticeWorkspace || actionLinksWorkspace || resumeBuilderWorkspace || coverLetterWorkspace || mockInterviewWorkspace || negotiationWorkspace) {
    const response = NextResponse.next();
    response.headers.set('cache-control', 'private, no-store');
    response.headers.set('x-robots-tag', 'noindex, nofollow');
    response.headers.set('referrer-policy', 'no-referrer');
    return response;
  }

  const replacement = await catalogReplacementResponse(request);
  return replacement || NextResponse.next();
}

export const config = {
  matcher: "/:path*",
};
