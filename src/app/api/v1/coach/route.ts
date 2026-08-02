import { getSession } from '@/lib/server/session';
import { getCoachState, submitCoachSession, type CoachSessionAction } from '@/lib/server/coach';
import { errorResponse, jsonResponse } from '@/lib/server/http';

export async function GET(request: Request) {
  const session = await getSession(request);
  if (!session?.userId) return errorResponse('Authentication required.', 401, 'authentication_required');
  const assessmentId = new URL(request.url).searchParams.get('assessmentId');
  if (!assessmentId) return errorResponse('Assessment ID is required.', 400, 'assessment_id_required');
  return jsonResponse(await getCoachState(session.userId, assessmentId));
}

export async function POST(request: Request) {
  const session = await getSession(request);
  if (!session?.userId) return errorResponse('Authentication required.', 401, 'authentication_required');
  const key = request.headers.get('idempotency-key');
  if (!key || key.length > 200) return errorResponse('Idempotency-Key is required.', 400, 'idempotency_key_required');
  let body: { action?: CoachSessionAction; assessmentId?: string; sessionId?: string; message?: string; question?: string };
  try { body = await request.json(); } catch { return errorResponse('Invalid JSON.', 400, 'invalid_request'); }
  const action = body.action ?? 'start';
  const message = body.message ?? body.question;
  if (!['start', 'clarify', 'follow_up'].includes(action) || !body.assessmentId || typeof message !== 'string') {
    return errorResponse('Assessment, action, and message are required.', 400, 'invalid_request');
  }
  if (action !== 'start' && !body.sessionId) return errorResponse('Session ID is required.', 400, 'session_id_required');
  const result = await submitCoachSession({
    action,
    userId: session.userId,
    assessmentId: body.assessmentId,
    sessionId: body.sessionId,
    message,
    idempotencyKey: key,
  });
  if (!result.ok) {
    const status = result.code === 'ENTITLEMENT_REQUIRED' ? 403
      : ['COACH_QUOTA_EXHAUSTED', 'FOLLOW_UP_ALREADY_USED', 'CLARIFICATION_ALREADY_USED', 'IDEMPOTENCY_KEY_REUSED', 'IDEMPOTENCY_IN_PROGRESS'].includes(result.code) ? 409
      : result.code === 'COACH_PROVIDER_UNAVAILABLE' ? 503
      : ['ASSESSMENT_NOT_FOUND', 'SESSION_NOT_FOUND'].includes(result.code) ? 404
      : result.code === 'COACH_LEDGER_INCONSISTENT' ? 500
      : 422;
    const messageByCode: Record<string, string> = {
      COACH_QUOTA_EXHAUSTED: 'All 5 structured coaching sessions have been used.',
      COACH_PROVIDER_UNAVAILABLE: 'Career Coach is temporarily unavailable. Your session quota was not used.',
      ASSESSMENT_NOT_FOUND: 'Assessment not found.',
      SESSION_NOT_FOUND: 'Coaching session not found.',
      FOLLOW_UP_ALREADY_USED: 'The included follow-up for this session has already been used.',
      CLARIFICATION_ALREADY_USED: 'This session can no longer accept another clarification.',
      SUPPORTED_INTENT_REQUIRED: 'Please connect your message to career exploration, skill building, a transition, interview preparation, or next-step planning.',
      COACH_LEDGER_INCONSISTENT: 'This coaching session could not be completed. Your quota was not increased.',
      ENTITLEMENT_REQUIRED: 'An active Full Career Report is required.',
      UNSAFE_PROVIDER_PAYLOAD: 'This message cannot be safely mapped to a supported career intent.',
      IDEMPOTENCY_KEY_REUSED: 'This Idempotency-Key was already used with a different action payload.',
      IDEMPOTENCY_IN_PROGRESS: 'An action with this Idempotency-Key is already processing.',
    };
    return errorResponse(messageByCode[result.code] || 'This coaching session could not be completed.', status, result.code.toLowerCase());
  }
  return jsonResponse(result, { status: result.duplicate ? 200 : action === 'start' ? 201 : 200 });
}
