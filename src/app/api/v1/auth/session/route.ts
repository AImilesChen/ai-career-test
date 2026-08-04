import { NextRequest } from 'next/server';
import { getSession, createAnonymousSession, signSession, createSessionCookieHeader, createClearSessionCookieHeader, csrfCookieHeader, revokeSession } from '@/lib/server/session';
import { jsonResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { env } from '@/lib/server/env';
import { getResumeDirectionPackAccess, type JourneyDb } from '@/lib/server/journey';


export async function GET(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  let session = await getSession(request as unknown as Request);
  let cookie: string | null = null;
  if (!session) {
    session = await createAnonymousSession();
    const signed = await signSession(session.id, env().SESSION_SECRET);
    cookie = createSessionCookieHeader(signed);
  }
  let resumeDirectionPack: 'required' | 'activation_required' | 'active' = 'required';
  if (session.userId) {
    try {
      resumeDirectionPack = (await getResumeDirectionPackAccess(env().DB as JourneyDb, session.userId)).state;
    } catch {
      // Keep authentication available and fail closed when entitlement lookup is unavailable.
    }
  }
  const body = {
    user: session.userId
      ? { id: session.userId, email: session.email, name: session.name, image: session.picture }
      : null,
    access: { resumeDirectionPack },
  };
  const cookies = [csrfCookieHeader(session.csrfToken)];
  if (cookie) cookies.unshift(cookie);
  return jsonResponse(body, { headers: corsHeaders(), cookies });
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
