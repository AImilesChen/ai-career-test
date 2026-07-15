import { NextRequest } from 'next/server';
import { handleStripeWebhook } from '@/lib/server/stripe';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';

export const runtime = 'edge';

export async function POST(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const payload = await request.text();
  const signature = request.headers.get('stripe-signature') || '';
  try {
    const result = await handleStripeWebhook(payload, signature);
    return jsonResponse(result, { headers: corsHeaders() });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'webhook_failed';
    return errorResponse(message, 400, 'webhook_failed');
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
