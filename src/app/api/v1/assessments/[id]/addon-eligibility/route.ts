import { getSession } from '@/lib/server/session';
import { getAddonEligibility } from '@/lib/server/commerce-remediation';
import { errorResponse, jsonResponse } from '@/lib/server/http';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession(request); if (!session?.userId) return errorResponse('Authentication required.', 401, 'authentication_required');
  const { id: assessmentId } = await context.params; const originalOrderId = new URL(request.url).searchParams.get('originalOrderId');
  if (!originalOrderId) return errorResponse('Original order ID is required.', 400, 'original_order_required');
  return jsonResponse(await getAddonEligibility(session.userId, assessmentId, originalOrderId));
}
