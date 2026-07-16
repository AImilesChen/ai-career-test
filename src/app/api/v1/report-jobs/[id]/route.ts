import { NextRequest } from 'next/server';
import { getReportJob, processReportJob, retryReportJob, type ReportJob } from '@/lib/server/reports';
import { getSession, type Session } from '@/lib/server/session';
import { assessmentBelongsToSession, assessmentBelongsToUser } from '@/lib/server/assessments';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';

async function canAccess(job: ReportJob, session: Session): Promise<boolean> {
  return session.userId
    ? assessmentBelongsToUser(job.assessmentId, session.userId)
    : assessmentBelongsToSession(job.assessmentId, session.id);
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const { id } = await params;
  const job = await getReportJob(id);
  if (!job || !(await canAccess(job, session))) return errorResponse('Report job not found.', 404, 'not_found');
  return jsonResponse(job, { headers: corsHeaders() });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const { id } = await params;
  const existing = await getReportJob(id);
  if (!existing || !(await canAccess(existing, session))) return errorResponse('Report job not found.', 404, 'not_found');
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
