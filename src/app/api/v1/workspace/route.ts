import { getSession } from '@/lib/server/session';
import { env } from '@/lib/server/env';
import { errorResponse, jsonResponse } from '@/lib/server/http';

export async function GET(request: Request) {
  const session = await getSession(request);
  if (!session?.userId) return errorResponse('Authentication required.', 401, 'authentication_required');
  const rows = await env().DB.prepare(
    `SELECT o.id AS order_id, o.assessment_id, o.plan, o.status, o.entitlement,
            o.amount, o.currency, o.refund_status, o.original_order_id, o.fulfilled_at, o.created_at,
            CASE WHEN r.status='ready' AND r.r2_key IS NOT NULL THEN
              strftime('%Y-%m-%dT%H:%M:%fZ',MAX(r.created_at,r.updated_at,COALESCE(r.delivered_at,r.updated_at)),'+30 days')
            END AS file_expires_at,
            CASE WHEN a.id IS NULL THEN 'unlinked'
                 WHEN r.message='report_retention_expired' THEN 'expired'
                 ELSE r.status END AS report_status
     FROM orders o
     LEFT JOIN assessments a ON a.id=o.assessment_id AND a.user_id=o.user_id
     LEFT JOIN report_jobs r ON r.id=(SELECT j.id FROM report_jobs j WHERE j.order_id=o.id AND j.assessment_id=a.id ORDER BY j.updated_at DESC,j.id DESC LIMIT 1)
     WHERE o.user_id = ?
     ORDER BY COALESCE(o.fulfilled_at, o.created_at) DESC`,
  ).bind(session.userId).all();
  const resources = (rows.results || []).map((row: Record<string, unknown>) => ({
    orderId: String(row.order_id),
    assessmentId: row.report_status === 'unlinked' ? '' : String(row.assessment_id || ''),
    plan: String(row.plan),
    status: String(row.status),
    entitlement: String(row.entitlement),
    fileExpiresAt: row.file_expires_at ? String(row.file_expires_at) : null,
    reportStatus: row.report_status ? String(row.report_status) : null,
    refundStatus: String(row.refund_status || 'none'),
    amount: Number(row.amount),
    currency: String(row.currency),
    originalOrderId: row.original_order_id ? String(row.original_order_id) : null,
    fulfilledAt: row.fulfilled_at ? String(row.fulfilled_at) : null,
    createdAt: String(row.created_at),
  }));
  return jsonResponse({ resources }, {headers: {'Cache-Control':'private, no-store'}});
}
