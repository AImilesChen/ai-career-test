import { localTask } from '@/lib/continuation';
import { NextRequest } from 'next/server';
import { buildGoogleAuthUrl } from '@/lib/server/oauth';
import { redirectResponse, handleOptions } from '@/lib/server/http';


export async function GET(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const returnTo = request.nextUrl.searchParams.get('return_to') || '/';
  try {
    const path = localTask(returnTo);
    const target = path ? new URL(path, request.nextUrl.origin).href : returnTo;
    const { url, cookies } = await buildGoogleAuthUrl(target);
    return redirectResponse(url, 302, cookies);
  } catch {
    return redirectResponse('/auth-error', 302);
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
