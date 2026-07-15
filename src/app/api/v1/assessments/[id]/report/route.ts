import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { hasEntitlementForAssessment, hasEntitlementForAssessmentByUser } from '@/lib/server/assessments';
import { getReportJobByAssessmentId, generateSignedReportDownload, verifyDownloadToken } from '@/lib/server/reports';
import { env } from '@/lib/server/env';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';

export const runtime = 'edge';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const { id } = await params;

  // Allow signed token download for email links without requiring session entitlement
  const token = request.nextUrl.searchParams.get('token');
  if (token) {
    const verified = await verifyDownloadToken(token, env().SESSION_SECRET);
    if (!verified || verified.assessmentId !== id) {
      return errorResponse('Link expired or invalid.', 410, 'link_expired');
    }
    const job = await getReportJobByAssessmentId(id);
    if (!job || !job.r2Key) return errorResponse('Report not ready.', 404, 'report_not_ready');
    const download = await generateSignedReportDownload(id, job.r2Key);
    return jsonResponse(download, { headers: corsHeaders() });
  }

  const entitled = session.userId
    ? await hasEntitlementForAssessmentByUser(id, session.userId)
    : await hasEntitlementForAssessment(id, session.id);
  if (!entitled) return errorResponse('Purchase required.', 403, 'not_entitled');

  const job = await getReportJobByAssessmentId(id);
  if (!job || !job.r2Key) return errorResponse('Report not ready.', 404, 'report_not_ready');
  const download = await generateSignedReportDownload(id, job.r2Key);
  return jsonResponse(download, { headers: corsHeaders() });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
