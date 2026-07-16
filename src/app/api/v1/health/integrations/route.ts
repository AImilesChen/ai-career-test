import { NextRequest } from 'next/server';
import { jsonResponse, corsHeaders, handleOptions } from '@/lib/server/http';
import { integrationReadiness } from '@/lib/server/integrations';
import { env } from '@/lib/server/env';


export async function GET(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const ready = integrationReadiness(env() as unknown as Record<string, unknown>).status === 'ready';
  return jsonResponse({ ok: ready }, {
    status: ready ? 200 : 503,
    headers: { ...corsHeaders(), 'Cache-Control': 'no-store' },
  });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
