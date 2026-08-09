import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import {
  createReportDownloadResponse,
  generateSignedReportDownload,
  getReportJobByOrderId,
  verifyDownloadToken,
} from '@/lib/server/reports';
import { env } from '@/lib/server/env';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';


export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const { id } = await params;

  // Signed report links are self-authenticating. Downloads expire after seven days;
  // in-site viewer links use a deliberately short ten-minute bearer lifetime.
  const token = request.nextUrl.searchParams.get('token');
  if (token) {
    const verified = await verifyDownloadToken(token, env().SESSION_SECRET);
    if (!verified || verified.assessmentId !== id) {
      return errorResponse('Link expired or invalid.', 410, 'link_expired');
    }
    const entitlement = await env().DB.prepare(
      "SELECT j.id FROM report_jobs j JOIN orders o ON o.id=j.order_id WHERE j.assessment_id=? AND j.r2_key=? AND o.plan IN ('report','resume') AND o.status='fulfilled' AND o.entitlement='active' LIMIT 1",
    ).bind(id, verified.r2Key).first();
    if (!entitlement) return errorResponse('Report access was revoked.', 410, 'access_revoked');
    const object = await env().REPORTS_BUCKET.get(verified.r2Key);
    if (!object) return errorResponse('Report not found.', 404, 'report_not_found');
    return createReportDownloadResponse(
      object as { body: BodyInit; httpMetadata?: { contentType?: string } },
      `AI-Career-Test-${id}.pdf`,
      verified.purpose === 'viewer' && request.nextUrl.searchParams.get('view') === 'inline' ? 'inline' : 'attachment',
    );
  }

  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');

  const order = session.userId
    ? await env().DB.prepare("SELECT id FROM orders WHERE assessment_id=? AND user_id=? AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active' ORDER BY CASE plan WHEN 'resume' THEN 0 ELSE 1 END, fulfilled_at DESC, created_at DESC LIMIT 1").bind(id, session.userId).first()
    : await env().DB.prepare("SELECT id FROM orders WHERE assessment_id=? AND session_id=? AND user_id IS NULL AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active' ORDER BY CASE plan WHEN 'resume' THEN 0 ELSE 1 END, fulfilled_at DESC, created_at DESC LIMIT 1").bind(id, session.id).first();
  if (!order?.id) return errorResponse('Purchase required.', 403, 'not_entitled');

  const job = await getReportJobByOrderId(String(order.id));
  if (!job || !job.r2Key) return errorResponse('Report not ready.', 404, 'report_not_ready');
  const viewerPurpose = request.nextUrl.searchParams.get('purpose') === 'viewer';
  const download = await generateSignedReportDownload(id, job.r2Key, viewerPurpose ? 10 * 60 : undefined, viewerPurpose ? 'viewer' : 'download');
  return jsonResponse(download, { headers: corsHeaders() });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
