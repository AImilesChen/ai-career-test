import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { hasEntitlementForAssessment, hasEntitlementForAssessmentByUser } from '@/lib/server/assessments';
import { createReportJob, getReportJobByAssessmentId, retryReportJob } from '@/lib/server/reports';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';

export const runtime = 'edge';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const { id } = await params;
  const limit = await checkRateLimit(rateLimitKey('report_create', request as unknown as Request), 10);
  if (!limit.allowed) return errorResponse('Too many requests.', 429, 'rate_limited');

  const entitled = session.userId
    ? await hasEntitlementForAssessmentByUser(id, session.userId)
    : await hasEntitlementForAssessment(id, session.id);
  if (!entitled) return errorResponse('Purchase required.', 403, 'not_entitled');

  const existing = await getReportJobByAssessmentId(id);
  if (existing) return jsonResponse(existing, { headers: corsHeaders() });

  try {
    const job = await createReportJob(id);
    return jsonResponse(job, { headers: corsHeaders() });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'report_job_failed';
    return errorResponse(message, 500, 'report_job_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
