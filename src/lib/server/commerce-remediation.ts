import { phaseThree } from './career-access';
import { env } from './env';
import { generateId } from './crypto';
import { revokeCoachForOrder } from './coach-revocation';
import { getStripeRuntimeConfig } from './stripe-config';
import { classifyStripeRefund } from './refund-state';

export const ADDON_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export type AddonError = 'ORIGINAL_ORDER_NOT_FOUND' | 'ASSESSMENT_MISMATCH' | 'ORIGINAL_ORDER_INACTIVE' | 'UPGRADE_WINDOW_EXPIRED' | 'ALREADY_OWNED';
export type BaseOrder = { ownerId: string | null; assessmentId: string | null; status: string; entitlement: string; fulfilledAt: string | null };
export function addonEligibility(base: BaseOrder | null, userId: string, assessmentId: string, now = Date.now()): { eligible: true; expiresAt: string } | { eligible: false; code: AddonError } {
  if (!base || !base.ownerId || base.ownerId !== userId) return { eligible: false, code: 'ORIGINAL_ORDER_NOT_FOUND' };
  if (base.assessmentId !== assessmentId) return { eligible: false, code: 'ASSESSMENT_MISMATCH' };
  if (base.status !== 'fulfilled' || base.entitlement !== 'active' || !base.fulfilledAt) return { eligible: false, code: 'ORIGINAL_ORDER_INACTIVE' };
  const expires = Date.parse(base.fulfilledAt) + ADDON_WINDOW_MS;
  if (!Number.isFinite(expires) || now > expires) return { eligible: false, code: 'UPGRADE_WINDOW_EXPIRED' };
  return { eligible: true, expiresAt: new Date(expires).toISOString() };
}
export function dependentRevocation(kind: 'report' | 'report_to_resume_addon', dependentIds: string[]) {
  return { revokeBase: kind === 'report', refundOrderIds: kind === 'report' ? dependentIds : [] };
}
export function reportFailureTransition(attempt: number, refundExists: boolean, failure: 'generation' | 'email' = 'generation') {
  if (failure === 'email') return { status: 'ready' as const, enqueueRefund: false };
  if (attempt < 3) return { status: 'retry_wait' as const, enqueueRefund: false };
  return { status: 'failed_final' as const, enqueueRefund: !refundExists };
}

type Db = ReturnType<typeof env>['DB'];
export async function getAddonEligibility(userId: string, assessmentId: string, originalOrderId: string, now = Date.now(), db: Db = env().DB) {
  if(originalOrderId.startsWith('included_'))return {eligible:false as const,code:'ALREADY_OWNED' as const};
  if(phaseThree() && await db.prepare("SELECT 1 FROM career_checkout WHERE upgrade_order=? AND state<>'expired'").bind(originalOrderId).first()) return {eligible:false as const,code:'ALREADY_OWNED' as const};
  const row = await db.prepare(`SELECT id, user_id, assessment_id, status, entitlement, fulfilled_at FROM orders WHERE id = ? AND plan = 'report'`).bind(originalOrderId).first();
  const result = addonEligibility(row ? { ownerId: row.user_id, assessmentId: row.assessment_id, status: row.status, entitlement: row.entitlement, fulfilledAt: row.fulfilled_at } : null, userId, assessmentId, now);
  if (!result.eligible) return result;
  const owned = await db.prepare(`SELECT id FROM orders WHERE user_id = ? AND assessment_id = ? AND plan IN ('resume','report_to_resume_addon') AND entitlement = 'active' LIMIT 1`).bind(userId, assessmentId).first();
  return owned ? { eligible: false as const, code: 'ALREADY_OWNED' as const } : result;
}
export async function recordIneligibleAddonPayment(orderId: string, reason: string, db: Db = env().DB): Promise<void> {
  const now = new Date().toISOString();
  await db.batch([
    db.prepare("UPDATE orders SET status='paid', entitlement='revoked', refund_status='pending', updated_at=? WHERE id=? AND plan='report_to_resume_addon' AND status IN ('checkout_pending','processing','failed') AND entitlement<>'active'").bind(now, orderId),
    db.prepare("INSERT OR IGNORE INTO refund_outbox (id,order_id,reason,status,attempts,created_at,updated_at) SELECT ?,?,?,'pending',0,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='paid' AND entitlement='revoked' AND refund_status='pending' AND updated_at=?) AND NOT EXISTS (SELECT 1 FROM refund_outbox WHERE order_id=?)")
      .bind(generateId('rfnd'), orderId, reason.slice(0, 100), now, now, orderId, now, orderId),
  ]);
}

export async function enqueueDependentRefunds(baseOrderId: string, db: Db = env().DB): Promise<number> {
  const now = new Date().toISOString();
  const dependents = await db.prepare(`SELECT id FROM orders WHERE original_order_id = ? AND plan = 'report_to_resume_addon' AND status IN ('checkout_pending','processing','paid','fulfilled')`).bind(baseOrderId).all();
  const rows = (dependents.results || []) as Array<{ id: string }>;
  for (const row of rows) {
    await db.prepare(`UPDATE orders SET entitlement = 'revoked', refund_status = 'pending', updated_at = ? WHERE id = ? AND refund_status <> 'refunded'`).bind(now, row.id).run();
    await db.prepare(`INSERT OR IGNORE INTO refund_outbox (id, order_id, reason, status, attempts, created_at, updated_at) VALUES (?, ?, 'base_order_revoked', 'pending', 0, ?, ?)`).bind(generateId('rfnd'), row.id, now, now).run();
  }
  return rows.length;
}
export async function recordTerminalReportFailure(orderId: string, reportJobId: string, errorCode: string, db: Db = env().DB) {
  const now = new Date().toISOString();
  const claim = await db.prepare(`UPDATE report_jobs SET attempt_count = attempt_count + 1, status = CASE WHEN attempt_count + 1 >= 3 THEN 'failed_final' ELSE 'retry_wait' END, message = ?, updated_at = ? WHERE id = ? AND attempt_count < 3 AND status <> 'ready'`).bind(errorCode.slice(0, 100), now, reportJobId).run();
  if (!Number(claim.meta?.changes || 0)) return { changed: false, refundQueued: false };
  const job = await db.prepare('SELECT attempt_count, status FROM report_jobs WHERE id = ?').bind(reportJobId).first();
  if (job?.status !== 'failed_final') return { changed: true, refundQueued: false };
  await db.prepare(`UPDATE orders SET entitlement = 'revoked', refund_status = 'pending', updated_at = ? WHERE id = ? AND plan IN ('report','resume') AND entitlement <> 'revoked'`).bind(now, orderId).run();
  await revokeCoachForOrder(orderId, db, now);
  const insert = await db.prepare(`INSERT OR IGNORE INTO refund_outbox (id, order_id, report_job_id, reason, status, attempts, created_at, updated_at) VALUES (?, ?, ?, 'report_generation_failed_final', 'pending', 0, ?, ?)`).bind(generateId('rfnd'), orderId, reportJobId, now, now).run();
  return { changed: true, refundQueued: Number(insert.meta?.changes || 0) === 1 };
}

export async function processRefundOutbox(orderId: string, fetcher: typeof fetch = fetch, db: Db = env().DB) {
  const row = await db.prepare(`SELECT r.id refund_id,r.status,o.payment_intent_id,o.amount,o.currency FROM refund_outbox r JOIN orders o ON o.id=r.order_id WHERE r.order_id=? AND r.status IN ('pending','failed') ORDER BY r.created_at LIMIT 1`).bind(orderId).first();
  if (!row) return { status: 'none' as const };
  let secretKey = '';
  try { secretKey = getStripeRuntimeConfig().secretKey; } catch { /* handled below */ }
  if (!row.payment_intent_id || !secretKey) {
    const unavailableAt = new Date().toISOString();
    await db.batch([
      db.prepare(`UPDATE refund_outbox SET status='manual_action',attempts=attempts+1,last_error_code='refund_configuration_unavailable',updated_at=? WHERE id=?`).bind(unavailableAt,row.refund_id),
      db.prepare(`UPDATE orders SET entitlement='revoked',refund_status='failed',updated_at=? WHERE id=? AND refund_status<>'refunded'`).bind(unavailableAt,orderId),
    ]);
    return { status: 'manual_action' as const };
  }
  const now = new Date().toISOString();
  const claim = await db.prepare(`UPDATE refund_outbox SET status='processing',attempts=attempts+1,updated_at=? WHERE id=? AND status IN ('pending','failed')`).bind(now,row.refund_id).run();
  if (!Number(claim.meta?.changes || 0)) return { status: 'processing' as const };
  await db.prepare(`UPDATE orders SET entitlement='revoked',refund_status='processing',updated_at=? WHERE id=? AND refund_status<>'refunded'`).bind(now,orderId).run();
  try {
    const response = await fetcher('https://api.stripe.com/v1/refunds', { method: 'POST', headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `refund-outbox-${row.refund_id}` }, body: new URLSearchParams({ payment_intent: String(row.payment_intent_id), amount: String(row.amount) }) });
    if (!response.ok) throw new Error(`stripe_refund_${response.status}`);
    const refund = classifyStripeRefund(await response.json() as { id?: string; status?: string });
    if (refund.state === 'processing') {
      await db.batch([
        db.prepare(`UPDATE refund_outbox SET status='processing',stripe_refund_id=?,last_error_code=NULL,updated_at=? WHERE id=?`).bind(refund.id,now,row.refund_id),
        db.prepare(`UPDATE orders SET entitlement='revoked',refund_status='processing',updated_at=? WHERE id=? AND refund_status<>'refunded'`).bind(now,orderId),
      ]);
      await revokeCoachForOrder(orderId, db, now);
      return { status: 'processing' as const };
    }
    await db.batch([
      db.prepare(`UPDATE refund_outbox SET status='refunded',stripe_refund_id=?,last_error_code=NULL,updated_at=? WHERE id=?`).bind(refund.id,now,row.refund_id),
      db.prepare(`UPDATE orders SET status='refunded',entitlement='revoked',refund_status='refunded',updated_at=? WHERE id=?`).bind(now,orderId),
    ]);
    await revokeCoachForOrder(orderId, db, now);
    return { status: 'refunded' as const };
  } catch (error) {
    const code = error instanceof Error ? error.message.slice(0,100) : 'stripe_refund_failed';
    await db.batch([
      db.prepare(`UPDATE refund_outbox SET status='failed',last_error_code=?,next_attempt_at=?,updated_at=? WHERE id=?`).bind(code,new Date(Date.now()+3600e3).toISOString(),now,row.refund_id),
      db.prepare(`UPDATE orders SET entitlement='revoked',refund_status='failed',updated_at=? WHERE id=? AND refund_status<>'refunded'`).bind(now,orderId),
    ]);
    return { status: 'failed' as const };
  }
}
