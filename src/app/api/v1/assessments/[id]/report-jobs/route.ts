import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { createReportJob, getReportJobByOrderId, processReportJob } from '@/lib/server/reports';
import { env } from '@/lib/server/env';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { checkRateLimit, rateLimitKey } from '@/lib/server/ratelimit';


export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const { id } = await params;
  const limit = await checkRateLimit(rateLimitKey('report_create', request as unknown as Request), 10);
  if (!limit.allowed) return errorResponse('Too many requests.', 429, 'rate_limited');

  const order = session.userId
    ? await env().DB.prepare("SELECT id FROM orders WHERE assessment_id=? AND user_id=? AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active' ORDER BY CASE plan WHEN 'resume' THEN 0 ELSE 1 END, fulfilled_at DESC, created_at DESC LIMIT 1").bind(id, session.userId).first()
    : await env().DB.prepare("SELECT id FROM orders WHERE assessment_id=? AND session_id=? AND user_id IS NULL AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active' ORDER BY CASE plan WHEN 'resume' THEN 0 ELSE 1 END, fulfilled_at DESC, created_at DESC LIMIT 1").bind(id, session.id).first();
  if (!order?.id) return errorResponse('Purchase required.', 403, 'not_entitled');

  try {
    const orderId = String(order.id);
    const existing = await getReportJobByOrderId(orderId);
    const job = existing || await createReportJob(id, orderId);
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
