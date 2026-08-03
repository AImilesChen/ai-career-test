import { NextRequest } from 'next/server';
import { env } from '@/lib/server/env';
import { jsonResponse } from '@/lib/server/http';
import { getSession } from '@/lib/server/session';
import { getWorkspaceAccess, type WorkspaceAccessDb } from '@/lib/server/workspace-access';

export async function GET(request: NextRequest): Promise<Response> {
  const session = await getSession(request as unknown as Request);
  if (!session?.userId) return jsonResponse({ error: { code: 'unauthorized', message: 'Sign in is required.' } }, { status: 401 });
  try {
    return jsonResponse(await getWorkspaceAccess(env().DB as WorkspaceAccessDb, session.userId));
  } catch {
    return jsonResponse({ error: { code: 'workspace_access_unavailable', message: 'Workspace access could not be verified. Try again.' } }, { status: 503 });
  }
}
