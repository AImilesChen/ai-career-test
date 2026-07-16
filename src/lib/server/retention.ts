type D1Like = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      all(): Promise<{ results?: Array<Record<string, unknown>> }>;
      run(): Promise<{ meta?: { changes?: number } }>;
    };
  };
};

type BucketLike = { delete(key: string): Promise<unknown> };

export async function runRetentionCleanup(db: D1Like, bucket: BucketLike, now = new Date()) {
  const assessmentCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const webhookCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const authCutoffEpoch = Math.floor(now.getTime() / 1000);
  const idempotencyCutoffEpoch = authCutoffEpoch - 7 * 24 * 60 * 60;
  const objects = await db.prepare(
    'SELECT r2_key FROM report_jobs WHERE r2_key IS NOT NULL AND assessment_id IN (SELECT id FROM assessments WHERE created_at < ?)',
  ).bind(assessmentCutoff).all();
  const keys = (objects.results || []).map((row) => String(row.r2_key)).filter(Boolean);
  for (const key of keys) await bucket.delete(key);

  await db.prepare('DELETE FROM assessments WHERE created_at < ?').bind(assessmentCutoff).run();
  // Orders are durable financial/entitlement records. Expired sessions that anchor an
  // order must not be deleted because the original schema uses ON DELETE CASCADE.
  // Minimize their authentication PII, then remove only unreferenced sessions.
  await db.prepare(
    `UPDATE sessions SET user_id = NULL, email = NULL, name = NULL, picture = NULL, updated_at = ?
     WHERE expires_at <= ? AND EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)`,
  ).bind(authCutoffEpoch, authCutoffEpoch).run();
  await db.prepare(
    'DELETE FROM sessions WHERE expires_at <= ? AND NOT EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)',
  ).bind(authCutoffEpoch).run();
  await db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').bind(authCutoffEpoch).run();
  await db.prepare('DELETE FROM idempotency_keys WHERE created_at <= ?').bind(idempotencyCutoffEpoch).run();
  await db.prepare("DELETE FROM stripe_webhook_events WHERE updated_at < ? AND status IN ('processed', 'failed')")
    .bind(webhookCutoff).run();
  return { assessmentCutoff, reportObjectsDeleted: keys.length };
}