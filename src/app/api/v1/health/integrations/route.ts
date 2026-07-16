import { NextRequest } from 'next/server';
import { env } from '@/lib/server/env';
import { jsonResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { integrationReadiness } from '@/lib/server/integrations';


export async function GET(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const e = env();
  return jsonResponse(integrationReadiness(e as unknown as Record<string, unknown>), { headers: corsHeaders() });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
