import { NextRequest } from 'next/server';
import { getOrderByCheckoutSessionId } from '@/lib/server/orders';
import { jsonResponse, errorResponse, corsHeaders, handleOptions } from '@/lib/server/http';

export const runtime = 'edge';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptions();
  const { id } = await params;
  const order = await getOrderByCheckoutSessionId(id);
  if (!order) {
    return errorResponse('Order not found.', 404, 'not_found');
  }
  return jsonResponse(
    {
      id: order.id,
      status: order.status,
      entitlement: order.entitlement,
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
