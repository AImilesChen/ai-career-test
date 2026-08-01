import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { getAssessment, getAssessmentForUser, assessmentBelongsToSession, assessmentBelongsToUser } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';


export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) {
    return errorResponse('Session expired.', 401, 'session_expired');
  }
  const { id } = await params;
  const belongs = session.userId
    ? await assessmentBelongsToUser(id, session.userId)
    : await assessmentBelongsToSession(id, session.id);
  if (!belongs) {
    return errorResponse('Forbidden.', 403, 'forbidden');
  }
  const assessment = session.userId
    ? await getAssessmentForUser(id, session.userId)
    : await getAssessment(id, session.id);
  if (!assessment) {
    return errorResponse('Assessment not found.', 404, 'not_found');
  }
  return jsonResponse({ ...assessment, status: 'complete' }, { headers: corsHeaders() });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
