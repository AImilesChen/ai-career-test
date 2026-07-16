import { NextRequest } from 'next/server';
import { getReportJob, processReportJob, retryReportJob } from '@/lib/server/reports';
import { getSession } from '@/lib/server/session';
import { assessmentBelongsToSession, assessmentBelongsToUser } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const { id } = await params;
  const existing = await getReportJob(id);
  if (!existing) return errorResponse('Report job not found.', 404, 'not_found');
  const owned = session.userId
    ? await assessmentBelongsToUser(existing.assessmentId, session.userId)
    : await assessmentBelongsToSession(existing.assessmentId, session.id);
  if (!owned) return errorResponse('Report job not found.', 404, 'not_found');
  const reset = await retryReportJob(id);
  if (!reset) return errorResponse('Report job not found.', 404, 'not_found');
  try {
    const job = await processReportJob(reset);
    return jsonResponse(job, { headers: corsHeaders() });
  } catch {
    return errorResponse('Report generation failed and can be retried.', 502, 'report_job_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
