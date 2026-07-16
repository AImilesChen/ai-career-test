import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { getActiveOrderForAssessment } from '@/lib/server/orders';
import { createReportJob, getReportJobByOrderId, processReportJob } from '@/lib/server/reports';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';


export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const { id } = await params;
  const limit = await checkRateLimit(rateLimitKey('report_create', request as unknown as Request), 10);
  if (!limit.allowed) return errorResponse('Too many requests.', 429, 'rate_limited');

  if (!session.userId || !session.email) return errorResponse('Google sign-in required.', 401, 'google_sign_in_required');
  const checkoutSessionId = request.nextUrl.searchParams.get('checkout_session_id');
  const order = await getActiveOrderForAssessment(id, { userId: session.userId, sessionId: session.id }, checkoutSessionId);
  if (!order) return errorResponse('Purchase required.', 403, 'not_entitled');

  try {
    const existing = await getReportJobByOrderId(order.id);
    const job = existing || await createReportJob(id, order.id, order.plan);
    if (job.status === 'ready' || job.status === 'generating') {
      return jsonResponse(job, { headers: corsHeaders() });
    }
    const processed = await processReportJob(job);
    return jsonResponse(processed, { headers: corsHeaders() });
  } catch {
    return errorResponse('Report generation failed and can be retried.', 502, 'report_job_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
