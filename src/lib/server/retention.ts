type D1Like = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      all(): Promise<{ results?: Array<Record<string, unknown>> }>;
      run(): Promise<{ meta?: { changes?: number } }>;
    };
  };
};

type BucketLike = { delete(key: string): Promise<unknown> };

export async function runRetentionCleanup(db: D1Like, reportBucket: BucketLike, resumeBucket: BucketLike, now = new Date()) {
  const assessmentCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const webhookCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const authCutoffEpoch = Math.floor(now.getTime() / 1000);
  const idempotencyCutoffEpoch = authCutoffEpoch - 7 * 24 * 60 * 60;
  const objects = await db.prepare(
    'SELECT r2_key FROM report_jobs WHERE r2_key IS NOT NULL AND assessment_id IN (SELECT id FROM assessments WHERE created_at < ?)',
  ).bind(assessmentCutoff).all();
  const keys = (objects.results || []).map((row) => String(row.r2_key)).filter(Boolean);
  for (const key of keys) await reportBucket.delete(key);

  const nowIso = now.toISOString();
  const resumeIdempotencyCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const queuedDeletions = await db.prepare(
    "SELECT q.r2_key FROM resume_object_deletions q WHERE q.status = 'queued' AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l LEFT JOIN analyses a ON q.resource_type = 'analysis' AND a.id = q.resource_id WHERE l.action = 'legal_hold' AND ((l.resource_type = q.resource_type AND l.resource_id = q.resource_id) OR (l.resource_type = 'document' AND l.resource_id = a.document_id))) ORDER BY q.created_at LIMIT 100",
  ).bind().all();
  for (const row of queuedDeletions.results || []) {
    const key = String(row.r2_key || '');
    if (!key) continue;
    await resumeBucket.delete(key);
    await db.prepare("UPDATE resume_object_deletions SET status = 'completed', attempts = attempts + 1, completed_at = ? WHERE r2_key = ? AND status = 'queued'").bind(nowIso, key).run();
  }
  const expiredExports = await db.prepare(
    "SELECT e.id, e.r2_key FROM exports e JOIN analyses a ON a.id = e.analysis_id WHERE e.expires_at <= ? AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l WHERE l.action = 'legal_hold' AND ((l.resource_type = 'analysis' AND l.resource_id = e.analysis_id) OR (l.resource_type = 'document' AND l.resource_id = a.document_id)))",
  ).bind(nowIso).all();
  const exportRows = expiredExports.results || [];
  for (const row of exportRows) if (row.r2_key) await resumeBucket.delete(String(row.r2_key));
  await db.prepare("DELETE FROM exports WHERE expires_at <= ? AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l JOIN analyses a ON a.id = exports.analysis_id WHERE l.action = 'legal_hold' AND ((l.resource_type = 'analysis' AND l.resource_id = exports.analysis_id) OR (l.resource_type = 'document' AND l.resource_id = a.document_id)))").bind(nowIso).run();

  const expiredResumeObjects = await db.prepare(
    "SELECT d.r2_key FROM resume_documents d WHERE d.delete_at <= ? AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l WHERE l.action = 'legal_hold' AND ((l.resource_type = 'document' AND l.resource_id = d.id) OR (l.resource_type = 'analysis' AND EXISTS (SELECT 1 FROM analyses a WHERE a.document_id = d.id AND a.id = l.resource_id))))",
  ).bind(nowIso).all();
  const resumeKeys = (expiredResumeObjects.results || []).map((row) => String(row.r2_key)).filter(Boolean);
  for (const key of resumeKeys) await resumeBucket.delete(key);
  await db.prepare("DELETE FROM resume_documents WHERE delete_at <= ? AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l WHERE l.action = 'legal_hold' AND ((l.resource_type = 'document' AND l.resource_id = resume_documents.id) OR (l.resource_type = 'analysis' AND EXISTS (SELECT 1 FROM analyses a WHERE a.document_id = resume_documents.id AND a.id = l.resource_id))))").bind(nowIso).run();
  await db.prepare('DELETE FROM resume_idempotency_keys WHERE created_at <= ?').bind(resumeIdempotencyCutoff).run();

  await db.prepare('DELETE FROM assessments WHERE created_at < ?').bind(assessmentCutoff).run();
  await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(authCutoffEpoch).run();
  await db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').bind(authCutoffEpoch).run();
  await db.prepare('DELETE FROM idempotency_keys WHERE created_at <= ?').bind(idempotencyCutoffEpoch).run();
  await db.prepare("DELETE FROM stripe_webhook_events WHERE updated_at < ? AND status IN ('processed', 'failed')")
    .bind(webhookCutoff).run();
  return { assessmentCutoff, reportObjectsDeleted: keys.length };
}