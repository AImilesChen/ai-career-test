import { NextRequest, NextResponse } from "next/server";
import { getPublicCatalogEntry, isPublicCatalogEnabled } from "@/lib/server/journey-catalog";
import type { CatalogKind } from "@/lib/journey-catalog";
import { getPublicPost } from "@/lib/server/blog";
import { blogRoles } from "@/lib/server/blog-auth";
import { isBlogEnabled } from "@/lib/blog/contract";
import { env } from "@/lib/server/env";
import { getSession } from "@/lib/server/session";


const PUBLIC_CATALOG_DETAIL = /^\/(careers|interview-prep)\/([a-z0-9][a-z0-9-]{0,79})$/;
const PUBLIC_BLOG_DETAIL = /^\/blog\/([a-z0-9][a-z0-9-]{0,99})$/;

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

async function blogAvailabilityResponse(request: NextRequest): Promise<Response | null> {
  const match = PUBLIC_BLOG_DETAIL.exec(request.nextUrl.pathname);
  if (!match) return null;
  try {
    const result = await getPublicPost(match[1]);
    if (result.status === 410) return goneResponse();
    if (result.status === 404) return notFoundResponse();
  } catch {
    // Blog read failures must not interfere with unrelated site middleware.
  }
  return null;
}

async function blogAdminAccessResponse(request: NextRequest): Promise<Response | null> {
  if (!request.nextUrl.pathname.startsWith('/admin/blog')) return null;
  if (!isBlogEnabled(env().BLOG_ENABLED)) return notFoundResponse();
  try {
    const session = await getSession(request);
    if (!session?.userId) {
      const signIn = new URL('/api/v1/auth/google/start', request.url);
      const returnTo = new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, request.url);
      signIn.searchParams.set('return_to', returnTo.toString());
      return NextResponse.redirect(signIn);
    }
    if (!(await blogRoles(session.userId)).length) return notFoundResponse();
    return null;
  } catch {
    return notFoundResponse();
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

  const blogAdminAccess = await blogAdminAccessResponse(request);
  if (blogAdminAccess) return blogAdminAccess;

  const catalogListKind: CatalogKind | null = request.nextUrl.pathname === "/careers"
    ? "career"
    : request.nextUrl.pathname === "/interview-prep"
      ? "interview"
      : null;
  if (catalogListKind && !isPublicCatalogEnabled(catalogListKind)) return notFoundResponse();

  const adminRoute = request.nextUrl.pathname === '/admin' || request.nextUrl.pathname.startsWith('/api/v1/admin/') || request.nextUrl.pathname.startsWith('/admin/blog') || request.nextUrl.pathname.startsWith('/v1/admin/blog');
  const privatePracticeWorkspace = request.nextUrl.pathname.startsWith('/workspace/interview-practice');
  const actionLinksWorkspace = request.nextUrl.pathname.startsWith('/workspace/action-links');
  const resumeBuilderWorkspace = request.nextUrl.pathname.startsWith('/workspace/resumes');
  const coverLetterWorkspace = request.nextUrl.pathname.startsWith('/workspace/cover-letters');
  const mockInterviewWorkspace = request.nextUrl.pathname.startsWith('/workspace/mock-interviews');
  const negotiationWorkspace = request.nextUrl.pathname.startsWith('/workspace/negotiations');

  if (adminRoute || privatePracticeWorkspace || actionLinksWorkspace || resumeBuilderWorkspace || coverLetterWorkspace || mockInterviewWorkspace || negotiationWorkspace) {
    const response = NextResponse.next();
    response.headers.set('cache-control', 'private, no-store');
    response.headers.set('x-robots-tag', adminRoute && request.nextUrl.pathname.includes('/blog') ? 'noindex, nofollow, noarchive' : 'noindex, nofollow');
    response.headers.set('referrer-policy', 'no-referrer');
    return response;
  }

  const blogAvailability = await blogAvailabilityResponse(request);
  if (blogAvailability) return blogAvailability;
  const replacement = await catalogReplacementResponse(request);
  return replacement || NextResponse.next();
}

export const config = {
  matcher: "/:path*",
};
