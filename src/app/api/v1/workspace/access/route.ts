import { NextRequest } from 'next/server';
import { env } from '@/lib/server/env';
import { jsonResponse } from '@/lib/server/http';
import { membership } from '@/lib/server/career-access';
import { getSession } from '@/lib/server/session';
import { getWorkspaceAccess, type WorkspaceAccessDb } from '@/lib/server/workspace-access';

export async function GET(request: NextRequest): Promise<Response> {
  const session = await getSession(request as unknown as Request);
  if (!session?.userId) return jsonResponse({ error: { code: 'unauthorized', message: 'Sign in is required.' } }, { status: 401 });
  try {
    const access = await getWorkspaceAccess(env().DB as WorkspaceAccessDb, session.userId);
    const pro = await membership(session.userId);
    if (pro && !access.atsReviewRequired && access.reasonCode !== 'ENTITLEMENT_INCONSISTENT') {
      const capabilities = { ...access.capabilities };
      for (const name of ['resumeBuilder','coverLetterBuilder','interviewPractice','textMockInterview','negotiationPlanner'] as const) {
        if (capabilities[name].state !== 'in_progress') capabilities[name] = { state: 'available' };
      }
      return jsonResponse({ ...access, capabilities, access: 'active', reasonCode: 'ACTIVE', careerPro: true,
        expiresAt: new Date(pro.end_at * 1000).toISOString() }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    return jsonResponse(access);
  } catch {
    return jsonResponse({ error: { code: 'workspace_access_unavailable', message: 'Workspace access could not be verified. Try again.' } }, { status: 503 });
  }
}
