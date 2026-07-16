import { NextRequest } from 'next/server';
import { handleStripeWebhook } from '@/lib/server/stripe';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';


export async function POST(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const payload = await request.text();
  const signature = request.headers.get('stripe-signature') || '';
  try {
    const result = await handleStripeWebhook(payload, signature);
    return jsonResponse(result, { headers: corsHeaders() });
  } catch (error) {
    const signatureFailure = error instanceof Error && error.message.startsWith('Webhook signature verification failed');
    return errorResponse(
      signatureFailure ? 'Webhook signature rejected.' : 'Webhook processing failed.',
      signatureFailure ? 400 : 500,
      signatureFailure ? 'webhook_signature_invalid' : 'webhook_processing_failed',
    );
  }
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
