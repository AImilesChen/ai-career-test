import { NextRequest } from 'next/server';
import { getSession, createAnonymousSession, signSession, createSessionCookieHeader, createClearSessionCookieHeader, revokeSession } from '@/lib/server/session';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';

export const runtime = 'edge';

export async function GET(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  let session = await getSession(request as unknown as Request);
  let cookie: string | null = null;
  if (!session) {
    session = await createAnonymousSession();
    const signed = await signSession(session.id, process.env.SESSION_SECRET || '');
    cookie = createSessionCookieHeader(signed);
  }
  const body = {
    user: session.userId
      ? { id: session.userId, email: session.email, name: session.name, image: session.picture }
      : null,
  };
  return jsonResponse(body, { headers: corsHeaders(), cookies: cookie ? [cookie] : undefined });
}

export async function DELETE(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (session) await revokeSession(session.id);
  const cookie = createClearSessionCookieHeader();
  return jsonResponse({ signedOut: true }, { headers: corsHeaders(), cookies: [cookie] });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
