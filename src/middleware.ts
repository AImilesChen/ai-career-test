import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const isHttp = forwardedProto === "http" || request.nextUrl.protocol === "http:";

  if (!isHttp) {
    return NextResponse.next();
  }

  const secureUrl = request.nextUrl.clone();
  secureUrl.protocol = "https:";
  return NextResponse.redirect(secureUrl, 308);
}

export const config = {
  matcher: "/:path*",
};
