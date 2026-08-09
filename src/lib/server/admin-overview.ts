import { integrationReadiness } from './integrations';
import { maskEmail, safeReference } from './admin-auth';

type Db = {
  prepare(sql: string): { bind(...values: unknown[]): { all(): Promise<{ results?: Record<string, unknown>[] }> }; all(): Promise<{ results?: Record<string, unknown>[] }> };
};

async function rows(db: Db, sql: string): Promise<Record<string, unknown>[]> {
  const result = await db.prepare(sql).all();
  return result.results || [];
}

function number(value: unknown): number { return Number(value || 0); }
function text(value: unknown): string | null { return value == null ? null : String(value); }

export async function resendDomainHealth(environment: Record<string, unknown>, fetcher: typeof fetch = fetch) {
  const apiKey = typeof environment.RESEND_API_KEY === 'string' ? environment.RESEND_API_KEY : '';
  const from = typeof environment.RESEND_FROM === 'string' ? environment.RESEND_FROM : '';
  const sender = /<([^>]+)>/.exec(from)?.[1] || from;
  const domain = sender.split('@')[1]?.toLowerCase() || null;
  if (!apiKey || !domain) return { status: 'not_configured' as const, domain };
  try {
    const response = await fetcher('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!response.ok) return { status: 'provider_error' as const, domain, httpStatus: response.status };
    const payload = await response.json() as { data?: Array<{ name?: string; status?: string }> };
    const match = (payload.data || []).find((item) => item.name?.toLowerCase() === domain);
    return { status: match?.status || 'domain_absent', domain };
  } catch {
    return { status: 'unreachable' as const, domain };
  }
}

export async function getAdminOverview(db: Db, environment: Record<string, unknown>, fetcher: typeof fetch = fetch) {
  const [summaryRows, users, orders, reports, refunds, resend] = await Promise.all([
    rows(db, `SELECT
      (SELECT COUNT(*) FROM users) AS users_total,
      (SELECT COUNT(*) FROM sessions WHERE expires_at > unixepoch()) AS sessions_active,
      (SELECT COUNT(*) FROM orders) AS orders_total,
      (SELECT COUNT(*) FROM orders WHERE status = 'fulfilled' AND entitlement = 'active') AS orders_active,
      (SELECT COUNT(*) FROM orders WHERE refund_status IN ('pending','processing','failed')) AS refunds_open,
      (SELECT COUNT(*) FROM report_jobs WHERE status IN ('queued','generating','retry_wait')) AS reports_processing,
      (SELECT COUNT(*) FROM report_jobs WHERE delivery_status = 'failed') AS emails_failed`),
    rows(db, `SELECT id,email,provider,created_at,updated_at FROM users ORDER BY updated_at DESC LIMIT 25`),
    rows(db, `SELECT o.id,o.user_id,u.email,o.plan,o.amount,o.currency,o.status,o.entitlement,o.refund_status,o.checkout_session_id,o.payment_intent_id,o.created_at,o.updated_at
      FROM orders o LEFT JOIN users u ON u.id=o.user_id ORDER BY o.updated_at DESC LIMIT 50`),
    rows(db, `SELECT r.id,r.order_id,r.assessment_id,r.status,r.delivery_status,r.delivery_error,r.attempt_count,r.created_at,r.updated_at
      FROM report_jobs r ORDER BY r.updated_at DESC LIMIT 50`),
    rows(db, `SELECT r.id,r.order_id,r.status,r.reason,r.attempts AS attempt_count,r.last_error_code AS last_error,r.created_at,r.updated_at
      FROM refund_outbox r ORDER BY r.updated_at DESC LIMIT 50`),
    resendDomainHealth(environment, fetcher),
  ]);
  const summary = summaryRows[0] || {};
  return {
    generatedAt: new Date().toISOString(),
    summary: {
      usersTotal: number(summary.users_total), sessionsActive: number(summary.sessions_active), ordersTotal: number(summary.orders_total),
      ordersActive: number(summary.orders_active), refundsOpen: number(summary.refunds_open), reportsProcessing: number(summary.reports_processing), emailsFailed: number(summary.emails_failed),
    },
    runtime: {
      appEnv: text(environment.APP_ENV), stripeMode: text(environment.STRIPE_MODE) || 'not_configured',
      integrations: integrationReadiness(environment), resend,
    },
    users: users.map((row) => ({ id: safeReference(row.id), email: maskEmail(row.email), provider: text(row.provider), createdAt: text(row.created_at), updatedAt: text(row.updated_at) })),
    orders: orders.map((row) => ({
      id: safeReference(row.id), userId: safeReference(row.user_id), email: maskEmail(row.email), plan: text(row.plan), amount: number(row.amount), currency: text(row.currency),
      status: text(row.status), entitlement: text(row.entitlement), refundStatus: text(row.refund_status), checkoutSession: safeReference(row.checkout_session_id), paymentIntent: safeReference(row.payment_intent_id), createdAt: text(row.created_at), updatedAt: text(row.updated_at),
    })),
    reports: reports.map((row) => ({ id: safeReference(row.id), orderId: safeReference(row.order_id), assessmentId: safeReference(row.assessment_id), status: text(row.status), deliveryStatus: text(row.delivery_status), deliveryError: text(row.delivery_error), attempts: number(row.attempt_count), createdAt: text(row.created_at), updatedAt: text(row.updated_at) })),
    refunds: refunds.map((row) => ({ id: safeReference(row.id), orderId: safeReference(row.order_id), status: text(row.status), reason: text(row.reason), attempts: number(row.attempt_count), lastError: text(row.last_error), createdAt: text(row.created_at), updatedAt: text(row.updated_at) })),
  };
}
