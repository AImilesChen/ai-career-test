import { coachRevocationStatements } from './src/lib/server/coach-revocation';

type D1Result = { meta?: { changes?: number } };
type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all(): Promise<{ results?: Array<Record<string, unknown>> }>;
  run(): Promise<D1Result>;
};
type D1Database = {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
};
type RefundEnvironment = { DB: D1Database; STRIPE_TEST_SECRET_KEY?: string };
type RefundRow = { refund_id: string; order_id: string; payment_intent_id?: string; amount: number };

export async function cleanupGrowthData(environment: { DB: D1Database }, now = new Date()) {
  const nowIso = now.toISOString();
  const idempotencyCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const auditCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const rateWindowCutoff = Math.floor(now.getTime() / 1000) - 24 * 60 * 60;
  await environment.DB.batch([
    environment.DB.prepare(`UPDATE growth_share_events SET revoked_at=COALESCE(revoked_at,?),purge_status='not_required'
      WHERE plan_id IN (SELECT p.id FROM growth_action_plans p LEFT JOIN orders o ON o.id=p.source_order_id
        WHERE p.source_order_id IS NULL OR o.id IS NULL OR o.status<>'fulfilled' OR o.entitlement<>'active')`).bind(nowIso),
    environment.DB.prepare(`UPDATE growth_action_plans SET status='revoked_locked',updated_at=?
      WHERE status IN ('draft','active','paused') AND (source_order_id IS NULL OR NOT EXISTS
        (SELECT 1 FROM orders o WHERE o.id=growth_action_plans.source_order_id AND o.status='fulfilled' AND o.entitlement='active'))`).bind(nowIso),
    environment.DB.prepare(`UPDATE growth_action_plans SET status='archived_readonly',updated_at=?
      WHERE expiry_at<=? AND status IN ('draft','active','paused')`).bind(nowIso, nowIso),
    environment.DB.prepare("UPDATE growth_share_events SET revoked_at=COALESCE(revoked_at,?),purge_status='not_required' WHERE expires_at<=?").bind(nowIso, nowIso),
    environment.DB.prepare('DELETE FROM growth_action_plans WHERE delete_at<=?').bind(nowIso),
    environment.DB.prepare(`DELETE FROM growth_library_status WHERE user_id IN (
      SELECT u.id FROM users u WHERE NOT EXISTS (SELECT 1 FROM growth_entitlement_activations a WHERE a.user_id=u.id AND a.delete_at>?)
    )`).bind(nowIso),
    environment.DB.prepare('DELETE FROM growth_entitlement_activations WHERE delete_at<=?').bind(nowIso),
    environment.DB.prepare('DELETE FROM growth_audit_events WHERE created_at<?').bind(auditCutoff),
    environment.DB.prepare('DELETE FROM growth_idempotency_keys WHERE updated_at<?').bind(idempotencyCutoff),
    environment.DB.prepare('DELETE FROM growth_rate_limits WHERE window_start<?').bind(rateWindowCutoff),
  ]);
  return { processedAt: nowIso };
}

type ResumeBuilderEnvironment = {
  DB: D1Database;
  RESUME_BUCKET: { delete(key: string): Promise<void> };
};

type ExpiredResumeExport = { id: string; r2_key: string };

export async function cleanupResumeBuilderData(environment: ResumeBuilderEnvironment, now = new Date()) {
  const nowIso = now.toISOString();
  const generationCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const idempotencyCutoff = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  const coverIdempotencyCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  await environment.DB.prepare("UPDATE resume_exports_v2 SET status='expired',download_token_hash=NULL,updated_at=? WHERE status='ready' AND download_expires_at<=?")
    .bind(nowIso, nowIso).run();
  await environment.DB.prepare("UPDATE cover_letter_exports SET status='expired',updated_at=? WHERE status='ready' AND download_expires_at<=?")
    .bind(nowIso, nowIso).run();
  const expired = await environment.DB.prepare('SELECT id,r2_key FROM resume_exports_v2 WHERE object_delete_at<=? ORDER BY created_at LIMIT 100')
    .bind(nowIso).all();
  const expiredCoverLetters = await environment.DB.prepare('SELECT id,r2_key FROM cover_letter_exports WHERE object_delete_at<=? ORDER BY created_at LIMIT 100')
    .bind(nowIso).all();
  let deletedObjects = 0;
  let failedObjects = 0;
  for (const value of expired.results || []) {
    const row = value as ExpiredResumeExport;
    try {
      await environment.RESUME_BUCKET.delete(row.r2_key);
      await environment.DB.prepare('DELETE FROM resume_exports_v2 WHERE id=? AND object_delete_at<=?').bind(row.id, nowIso).run();
      deletedObjects += 1;
    } catch {
      failedObjects += 1;
    }
  }
  for (const value of expiredCoverLetters.results || []) {
    const row = value as ExpiredResumeExport;
    try {
      await environment.RESUME_BUCKET.delete(row.r2_key);
      await environment.DB.prepare('DELETE FROM cover_letter_exports WHERE id=? AND object_delete_at<=?').bind(row.id, nowIso).run();
      deletedObjects += 1;
    } catch {
      failedObjects += 1;
    }
  }
  await environment.DB.batch([
    environment.DB.prepare('DELETE FROM resume_projects_v2 WHERE delete_at<=? AND NOT EXISTS (SELECT 1 FROM resume_exports_v2 e WHERE e.project_id=resume_projects_v2.id)').bind(nowIso),
    environment.DB.prepare('DELETE FROM cover_letter_projects WHERE delete_at<=? AND NOT EXISTS (SELECT 1 FROM cover_letter_exports e WHERE e.project_id=cover_letter_projects.id)').bind(nowIso),
    environment.DB.prepare('DELETE FROM resume_generation_jobs_v2 WHERE updated_at<=?').bind(generationCutoff),
    environment.DB.prepare('DELETE FROM resume_idempotency_v2 WHERE updated_at<=?').bind(idempotencyCutoff),
    environment.DB.prepare('DELETE FROM cover_letter_idempotency WHERE updated_at<=?').bind(coverIdempotencyCutoff),
    environment.DB.prepare('DELETE FROM resume_lease_fences WHERE delete_at<=?').bind(nowIso),
  ]);
  return { processedAt: nowIso, deletedObjects, failedObjects };
}

export async function processRefundOutboxBatch(
  environment: RefundEnvironment,
  options: { fetcher?: typeof fetch; now?: Date; limit?: number } = {},
) {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);
  const staleProcessingBefore = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  const result = { selected: 0, processing: 0, refunded: 0, failed: 0, manualAction: 0 };
  const selected = await environment.DB.prepare(
    `SELECT r.id AS refund_id, r.order_id, o.payment_intent_id, o.amount
     FROM refund_outbox r JOIN orders o ON o.id = r.order_id
     WHERE ((r.status IN ('pending','failed') AND (r.next_attempt_at IS NULL OR r.next_attempt_at <= ?))
            OR (r.status='processing' AND r.updated_at <= ?))
       AND r.attempts < 20
     ORDER BY r.created_at LIMIT ?`,
  ).bind(nowIso, staleProcessingBefore, limit).all();
  const rows = (selected.results ?? []) as unknown as RefundRow[];
  result.selected = rows.length;

  for (const row of rows) {
    if (!environment.STRIPE_TEST_SECRET_KEY || !row.payment_intent_id) {
      await environment.DB.prepare(
        `UPDATE refund_outbox SET status='manual_action', attempts=attempts+1,
         last_error_code='refund_configuration_unavailable', updated_at=? WHERE id=? AND status IN ('pending','failed','processing')`,
      ).bind(nowIso, row.refund_id).run();
      result.manualAction += 1;
      continue;
    }

    const claim = await environment.DB.prepare(
      `UPDATE refund_outbox SET status='processing', attempts=attempts+1, updated_at=?
       WHERE id=? AND ((status IN ('pending','failed') AND (next_attempt_at IS NULL OR next_attempt_at <= ?))
                       OR (status='processing' AND updated_at <= ?))`,
    ).bind(nowIso, row.refund_id, nowIso, staleProcessingBefore).run();
    if (Number(claim.meta?.changes ?? 0) !== 1) continue;

    try {
      const response = await fetcher('https://api.stripe.com/v1/refunds', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${environment.STRIPE_TEST_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Idempotency-Key': `refund-outbox-${row.refund_id}`,
        },
        body: new URLSearchParams({ payment_intent: row.payment_intent_id, amount: String(row.amount) }),
      });
      if (!response.ok) throw new Error(`stripe_refund_${response.status}`);
      const refund = await response.json() as { id?: string; status?: string };
      if (!refund.id || !['succeeded', 'pending'].includes(refund.status ?? '')) throw new Error('stripe_refund_invalid_response');

      if (refund.status === 'pending') {
        await environment.DB.batch([
          environment.DB.prepare("UPDATE refund_outbox SET status='processing', stripe_refund_id=?, last_error_code=NULL, updated_at=? WHERE id=?").bind(refund.id, nowIso, row.refund_id),
          environment.DB.prepare("UPDATE orders SET entitlement='revoked', refund_status='processing', updated_at=? WHERE id=?").bind(nowIso, row.order_id),
          ...coachRevocationStatements(environment.DB, row.order_id, nowIso),
        ]);
        result.processing += 1;
      } else {
        await environment.DB.batch([
          environment.DB.prepare("UPDATE refund_outbox SET status='refunded', stripe_refund_id=?, last_error_code=NULL, updated_at=? WHERE id=?").bind(refund.id, nowIso, row.refund_id),
          environment.DB.prepare("UPDATE orders SET status='refunded', entitlement='revoked', refund_status='refunded', updated_at=? WHERE id=?").bind(nowIso, row.order_id),
          ...coachRevocationStatements(environment.DB, row.order_id, nowIso),
        ]);
        result.refunded += 1;
      }
    } catch (error) {
      const code = error instanceof Error ? error.message.slice(0, 100) : 'stripe_refund_failed';
      const nextAttemptAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
      await environment.DB.batch([
        environment.DB.prepare("UPDATE refund_outbox SET status='failed', last_error_code=?, next_attempt_at=?, updated_at=? WHERE id=?").bind(code, nextAttemptAt, nowIso, row.refund_id),
        environment.DB.prepare("UPDATE orders SET refund_status='failed', updated_at=? WHERE id=?").bind(nowIso, row.order_id),
      ]);
      result.failed += 1;
    }
  }
  return result;
}
