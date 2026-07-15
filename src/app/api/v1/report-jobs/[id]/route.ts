import { NextRequest } from 'next/server';
import { getReportJob, retryReportJob } from '@/lib/server/reports';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';

export const runtime = 'edge';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const { id } = await params;
  const job = await getReportJob(id);
  if (!job) return errorResponse('Report job not found.', 404, 'not_found');
  return jsonResponse(job, { headers: corsHeaders() });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const { id } = await params;
  const job = await retryReportJob(id);
  if (!job) return errorResponse('Report job not found.', 404, 'not_found');
  return jsonResponse(job, { headers: corsHeaders() });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
