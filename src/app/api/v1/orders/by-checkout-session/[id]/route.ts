import { NextRequest } from 'next/server';
import { getOrderByCheckoutSessionId } from '@/lib/server/orders';
import { getSession } from '@/lib/server/session';
import { resourceOwnedBySession } from '@/lib/server/authz';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';


export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const session = await getSession(request as unknown as Request);
  if (!session) return errorResponse('Session expired.', 401, 'session_expired');
  const { id } = await params;
  const order = await getOrderByCheckoutSessionId(id);
  if (!order) {
    return errorResponse('Order not found.', 404, 'not_found');
  }
  if (!resourceOwnedBySession(order, session)) {
    return errorResponse('Order not found.', 404, 'not_found');
  }
  return jsonResponse(
    {
      id: order.id,
      status: order.status,
      entitlement: order.entitlement,
      assessmentId: order.assessmentId,
      plan: order.plan,
      amount: order.amount,
      currency: order.currency,
      createdAt: order.createdAt,
    },
    { headers: corsHeaders() },
  );
}

export async function OPTIONS(): Promise<Response> {
  return handleOptions();
}
