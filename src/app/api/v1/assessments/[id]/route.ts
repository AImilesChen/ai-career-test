import { NextRequest } from 'next/server';
import { resultHistory } from '@/lib/server/result-history';
import { ownedReportOrder } from '@/lib/server/assessments';
import { env } from '@/lib/server/env';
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
  // A failed entitlement lookup must not turn an existing purchase into an offer.
  let reportAccess = null;
  try {
    const [item] = await resultHistory(session, id);
    if (item?.id === id) {
      const { access, processing, upgradeUntil } = item;
      if (access === 'free') {
        reportAccess = { access, processing };
      } else {
        const orderId = await ownedReportOrder(id, session);
        if (orderId) {
          const job = await env().DB.prepare(
            'SELECT status, message FROM report_jobs WHERE order_id=? AND assessment_id=? ORDER BY updated_at DESC,id DESC LIMIT 1'
          ).bind(orderId, id).first();
          const ready = job?.status === 'ready' && job.message !== 'report_retention_expired';
          reportAccess = { access, processing, upgradeUntil, ready };
        }
      }
    }
  } catch {
    // Keep the original assessment readable even during a temporary billing outage.
  }
  const { totals, strongest, matches, scoring, dataVersion, algorithmVersion, createdAt } = assessment;
  return jsonResponse({ id, totals, strongest, matches, scoring, dataVersion, algorithmVersion, createdAt,
    reportAccess, status: 'complete' }, { headers: { ...corsHeaders(), 'Cache-Control': 'private, no-store' } });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
