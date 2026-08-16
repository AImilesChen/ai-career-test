import { NextRequest } from 'next/server';
import { getSession, createAnonymousSession, signSession, createSessionCookieHeader, createClearSessionCookieHeader, csrfCookieHeader, revokeSession } from '@/lib/server/session';
import { jsonResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { env } from '@/lib/server/env';
import { getResumeDirectionPackAccess, type JourneyDb } from '@/lib/server/journey';
import { blogRoles } from '@/lib/server/blog-auth';
import { isAdminUser } from '@/lib/server/admin-auth';
import { canBlog, type BlogRole } from '@/lib/blog/contract';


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
  let roles: BlogRole[] = [];
  if (session.userId) {
    try {
      resumeDirectionPack = (await getResumeDirectionPackAccess(env().DB as JourneyDb, session.userId)).state;
    } catch {
      // Keep authentication available and fail closed when entitlement lookup is unavailable.
    }
    if (env().BLOG_ENABLED === 'true') {
      try {
        roles = await blogRoles(session.userId);
      } catch {
        // Keep authentication available and fail Blog navigation closed when role lookup is unavailable.
      }
    }
  }
  const body = {
    user: session.userId
      ? { id: session.userId, email: session.email, name: session.name, image: session.picture }
      : null,
    access: { resumeDirectionPack },
    capabilities: {
      fullSiteAdmin: session.userId ? isAdminUser(session.userId, env().ADMIN_USER_IDS) : false,
      blog: {
        roles,
        canView: canBlog(roles, 'view'),
        canEdit: canBlog(roles, 'edit'),
        canPublish: canBlog(roles, 'publish'),
        canManageAccess: canBlog(roles, 'manage_access'),
      },
    },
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
