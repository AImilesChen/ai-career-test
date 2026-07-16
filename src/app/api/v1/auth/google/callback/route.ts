import { NextRequest } from 'next/server';
import { retrieveAndDeleteOAuthState, exchangeGoogleCode, findOrCreateUser } from '@/lib/server/oauth';
import { createUserSession, getSession, signSession, createSessionCookieHeader } from '@/lib/server/session';
import { claimAnonymousAssessments } from '@/lib/server/assessments';
import { redirectResponse } from '@/lib/server/http';
import { env } from '@/lib/server/env';


export async function GET(request: NextRequest): Promise<Response> {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  if (error) {
    return redirectResponse(`/auth-error?error=${encodeURIComponent(error)}`, 302);
  }
  if (!code || !state) {
    return redirectResponse('/auth-error?error=invalid_request', 302);
  }

  const stored = await retrieveAndDeleteOAuthState(state);
  if (!stored) {
    return redirectResponse('/auth-error?error=invalid_state', 302);
  }

  // Verify cookie-bound state matches to prevent CSRF
  const cookieState = request.cookies.get('__aict_oauth_state')?.value;
  if (!cookieState || cookieState !== stored.state) {
    return redirectResponse('/auth-error?error=csrf', 302);
  }

  try {
    const previousSession = await getSession(request as unknown as Request);
    const payload = await exchangeGoogleCode(code, stored);
    const userId = await findOrCreateUser(payload.sub, payload.email, payload.name, payload.picture || null);
    const session = await createUserSession(userId, payload.email, payload.name || null, payload.picture || null);
    if (previousSession && !previousSession.userId) {
      await claimAnonymousAssessments(previousSession.id, session.id, userId);
    }
    const signed = await signSession(session.id, env().SESSION_SECRET);
    const cookie = createSessionCookieHeader(signed);
    return redirectResponse(stored.returnTo, 302, [cookie]);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'oauth_callback_failed';
    return redirectResponse(`/auth-error?error=${encodeURIComponent(message)}`, 302);
  }
}
