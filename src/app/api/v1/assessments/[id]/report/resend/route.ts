import { ownedReportOrder } from '@/lib/server/assessments';
import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { getReportJobByOrderId, resendReportLink, updateReportDeliveryStatus } from '@/lib/server/reports';
import { errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';


export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  if (!session.email) return errorResponse('Email required to resend.', 403, 'email_required');
  const { id } = await params;

  const orderId = await ownedReportOrder(id, session);
  if (!orderId) return errorResponse('Purchase required.', 403, 'not_entitled');

  const job = await getReportJobByOrderId(orderId);
  if (job?.message === 'report_retention_expired') return errorResponse('The PDF retention period ended.', 410, 'report_retention_expired');
  if (!job || job.assessmentId !== id || job.status !== 'ready' || !job.r2Key) return errorResponse('Report not ready.', 404, 'report_not_ready');

  try {
    await resendReportLink(id, job.r2Key, session.email);
    await updateReportDeliveryStatus(job.id, 'sent');
    return new Response(null, { status: 204, headers: corsHeaders() });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : 'resend_failed';
    await updateReportDeliveryStatus(job.id, 'failed', message);
    return errorResponse(message, 502, 'resend_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
