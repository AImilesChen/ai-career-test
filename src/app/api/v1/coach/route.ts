import { getSession } from '@/lib/server/session';
import { getCoachState, submitCoachQuestion } from '@/lib/server/coach';
import { errorResponse, jsonResponse } from '@/lib/server/http';
export async function GET(request: Request) {
  const session = await getSession(request); if (!session?.userId) return errorResponse('Authentication required.', 401, 'authentication_required');
  const assessmentId = new URL(request.url).searchParams.get('assessmentId'); if (!assessmentId) return errorResponse('Assessment ID is required.', 400, 'assessment_id_required');
  const state = await getCoachState(session.userId, assessmentId); return jsonResponse(state);
}
export async function POST(request: Request) {
  const session = await getSession(request); if (!session?.userId) return errorResponse('Authentication required.', 401, 'authentication_required');
  const key = request.headers.get('idempotency-key'); if (!key || key.length > 200) return errorResponse('Idempotency-Key is required.', 400, 'idempotency_key_required');
  let body: { assessmentId?: string; question?: string }; try { body = await request.json(); } catch { return errorResponse('Invalid JSON.', 400, 'invalid_request'); }
  if (!body.assessmentId || typeof body.question !== 'string') return errorResponse('Assessment and question are required.', 400, 'invalid_request');
  const result = await submitCoachQuestion({ userId: session.userId, assessmentId: body.assessmentId, text: body.question, idempotencyKey: key });
  if (!result.ok) {
    const status = result.code === 'ENTITLEMENT_REQUIRED' ? 403
      : result.code === 'COACH_QUOTA_EXHAUSTED' ? 409
      : result.code === 'COACH_PROVIDER_UNAVAILABLE' ? 503
      : result.code === 'ASSESSMENT_NOT_FOUND' ? 404
      : 422;
    const message = result.code === 'COACH_QUOTA_EXHAUSTED' ? 'All 5 questions have been used.'
      : result.code === 'COACH_PROVIDER_UNAVAILABLE' ? 'Career Coach is temporarily unavailable. Your question quota was not used.'
      : result.code === 'ASSESSMENT_NOT_FOUND' ? 'Assessment not found.'
      : 'This question cannot be safely mapped to a supported career intent.';
    return errorResponse(message, status, result.code.toLowerCase());
  }
  return jsonResponse(result, { status: result.duplicate ? 200 : 201 });
}
