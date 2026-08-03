import { getSession } from '@/lib/server/session';
import { env } from '@/lib/server/env';
import { errorResponse, jsonResponse } from '@/lib/server/http';

export async function GET(request: Request) {
  const session = await getSession(request);
  if (!session?.userId) return errorResponse('Authentication required.', 401, 'authentication_required');
  const rows = await env().DB.prepare(
    `SELECT o.id AS order_id, o.assessment_id, o.plan, o.status, o.entitlement,
            o.amount, o.currency, o.original_order_id, o.fulfilled_at, o.created_at, r.status AS report_status
     FROM orders o
     LEFT JOIN report_jobs r ON r.order_id = o.id
     WHERE o.user_id = ? AND o.assessment_id IS NOT NULL
     ORDER BY COALESCE(o.fulfilled_at, o.created_at) DESC`,
  ).bind(session.userId).all();
  const resources = (rows.results || []).map((row: Record<string, unknown>) => ({
    orderId: String(row.order_id),
    assessmentId: String(row.assessment_id),
    plan: String(row.plan),
    status: String(row.status),
    entitlement: String(row.entitlement),
    reportStatus: row.report_status ? String(row.report_status) : null,
    amount: Number(row.amount),
    currency: String(row.currency),
    originalOrderId: row.original_order_id ? String(row.original_order_id) : null,
    fulfilledAt: row.fulfilled_at ? String(row.fulfilled_at) : null,
    createdAt: String(row.created_at),
  }));
  return jsonResponse({ resources });
}
