import { NextRequest } from 'next/server';
import { getSession } from '@/lib/server/session';
import { getActiveOrderForAssessment } from '@/lib/server/orders';
import { jsonResponse, corsHeaders, handleOptions } from '@/lib/server/http';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session?.userId || !session.email) {
    return jsonResponse({ entitled: false }, {
      headers: { ...corsHeaders(), 'Cache-Control': 'no-store, private' },
    });
  }

  const { id } = await params;
  const checkoutSessionId = request.nextUrl.searchParams.get('checkout_session_id');
  const order = await getActiveOrderForAssessment(
    id,
    { userId: session.userId, sessionId: session.id },
    checkoutSessionId,
  );
  return jsonResponse(
    order ? { entitled: true, plan: order.plan } : { entitled: false },
    { headers: { ...corsHeaders(), 'Cache-Control': 'no-store, private' } },
  );
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
