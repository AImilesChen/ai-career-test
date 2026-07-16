import { NextRequest } from 'next/server';
import { buildGoogleAuthUrl } from '@/lib/server/oauth';
import { redirectResponse, errorResponse, handleOptions } from '@/lib/server/http';


export async function GET(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const returnTo = request.nextUrl.searchParams.get('return_to') || '/';
  try {
    const { url, cookies } = await buildGoogleAuthUrl(returnTo);
    return redirectResponse(url, 302, cookies);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'oauth_start_failed';
    return errorResponse(message, 500, 'oauth_start_failed', { cookies: [] });
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
