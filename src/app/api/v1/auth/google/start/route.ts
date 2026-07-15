import { NextRequest } from 'next/server';
import { buildGoogleAuthUrl } from '@/lib/server/oauth';
import { redirectResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { signSession } from '@/lib/server/session';

export const runtime = 'edge';

export async function GET(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const returnTo = request.nextUrl.searchParams.get('return_to') || '/';
  try {
    const { url, cookies } = await buildGoogleAuthUrl(returnTo);
    const sessionCookie = request.cookies.get('__aict_session')?.value;
    const cookieList = [...cookies];
    if (sessionCookie) {
      cookieList.push(sessionCookie);
    } else {
      // create an anonymous session bound cookie placeholder; actual session stored via create route not needed
      cookieList.push(''); // placeholder ignored by browser
    }
    return redirectResponse(url, 302, cookieList.filter(Boolean));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'oauth_start_failed';
    return errorResponse(message, 500, 'oauth_start_failed', { cookies: [] });
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
