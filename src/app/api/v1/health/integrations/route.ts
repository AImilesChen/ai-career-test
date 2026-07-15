import { NextRequest, NextResponse } from 'next/server';
import { env } from '@/lib/server/env';
import { jsonResponse, corsHeaders, handleOptions } from '@/lib/server/http';

export const runtime = 'edge';

export async function GET(request: NextRequest): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const e = env();
  const integrations = {
    google_oauth: Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET),
    assessment_persistence: true,
    stripe_test_checkout: Boolean(e.STRIPE_TEST_SECRET_KEY && e.STRIPE_TEST_PRICE_REPORT && e.STRIPE_TEST_PRICE_RESUME),
    stripe_webhook: Boolean(e.STRIPE_TEST_WEBHOOK_SECRET),
    order_entitlement_refund: true,
    ai_generation: Boolean(e.OPENAI_API_KEY),
    r2_signed_reports: Boolean(e.REPORTS_BUCKET),
    resend_delivery: Boolean(e.RESEND_API_KEY && e.RESEND_FROM),
  };
  return jsonResponse({ integrations, status: 'ready' }, { headers: corsHeaders() });
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
