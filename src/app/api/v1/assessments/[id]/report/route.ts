import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { getActiveOrderForAssessment } from '@/lib/server/orders';
import {
  createReportDownloadResponse,
  generateSignedReportDownload,
  getReportJob,
  getReportJobByOrderId,
  verifyDownloadToken,
} from '@/lib/server/reports';
import { env } from '@/lib/server/env';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';


export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const { id } = await params;

  // Signed report links are self-authenticating, expire after seven days, and stream the actual PDF.
  const token = request.nextUrl.searchParams.get('token');
  if (token) {
    const verified = await verifyDownloadToken(token, env().SESSION_SECRET);
    if (!verified || verified.assessmentId !== id) {
      return errorResponse('Link expired or invalid.', 410, 'link_expired');
    }
    const job = await getReportJob(verified.jobId);
    if (!job?.r2Key || job.r2Key !== verified.r2Key) {
      return errorResponse('Report not ready.', 404, 'report_not_ready');
    }
    const object = await env().REPORTS_BUCKET.get(job.r2Key);
    if (!object) return errorResponse('Report not found.', 404, 'report_not_found');
    return createReportDownloadResponse(
      object as { body: BodyInit; httpMetadata?: { contentType?: string } },
      `AI-Career-Test-${id}.pdf`,
    );
  }

  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');

  if (!session.userId || !session.email) return errorResponse('Google sign-in required.', 401, 'google_sign_in_required');
  const checkoutSessionId = request.nextUrl.searchParams.get('checkout_session_id');
  const order = await getActiveOrderForAssessment(id, { userId: session.userId, sessionId: session.id }, checkoutSessionId);
  if (!order) return errorResponse('Purchase required.', 403, 'not_entitled');

  const job = await getReportJobByOrderId(order.id);
  if (!job || !job.r2Key) return errorResponse('Report not ready.', 404, 'report_not_ready');
  const download = await generateSignedReportDownload(job);
  return jsonResponse(download, { headers: corsHeaders() });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
