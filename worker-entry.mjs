// Thin entrypoint around the generated OpenNext worker. Run `npm run cf:build`
// before Wrangler so `.open-next/worker.js` exists.
import { auditEntitlementConsistency, cleanupGrowthData, cleanupResumeBuilderData, processRefundOutboxBatch } from './worker-jobs.ts';
import { processBlogSchedules } from './blog-worker-jobs.ts';
import { handleFeedbackNotificationRelay } from './src/lib/server/feedback-notification-relay.ts';
import nextWorker, {
  BucketCachePurge,
  DOQueueHandler,
  DOShardedTagCache,
} from './.open-next/worker.js';

export { BucketCachePurge, DOQueueHandler, DOShardedTagCache };

async function cleanupExpiredData(env, now = new Date()) {
  const assessmentCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const authCutoff = Math.floor(now.getTime() / 1000);
  const idempotencyCutoff = authCutoff - 7 * 24 * 60 * 60;
  const webhookCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const rows = await env.DB.prepare(
    `SELECT r.r2_key FROM report_jobs r
     JOIN assessments a ON a.id = r.assessment_id
     WHERE a.created_at < ? AND r.r2_key IS NOT NULL`,
  ).bind(assessmentCutoff).all();
  for (const row of rows.results || []) {
    if (row.r2_key) await env.REPORTS_BUCKET.delete(row.r2_key);
  }
  const nowIso = now.toISOString();
  const resumeIdempotencyCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const queuedDeletions = await env.DB.prepare(
    "SELECT q.r2_key FROM resume_object_deletions q WHERE q.status = 'queued' AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l LEFT JOIN analyses a ON q.resource_type = 'analysis' AND a.id = q.resource_id WHERE l.action = 'legal_hold' AND ((l.resource_type = q.resource_type AND l.resource_id = q.resource_id) OR (l.resource_type = 'document' AND l.resource_id = a.document_id))) ORDER BY q.created_at LIMIT 100",
  ).all();
  for (const row of queuedDeletions.results || []) {
    if (!row.r2_key) continue;
    await env.RESUME_BUCKET.delete(row.r2_key);
    await env.DB.prepare("UPDATE resume_object_deletions SET status = 'completed', attempts = attempts + 1, completed_at = ? WHERE r2_key = ? AND status = 'queued'").bind(nowIso, row.r2_key).run();
  }
  const expiredExports = await env.DB.prepare(
    "SELECT e.r2_key FROM exports e JOIN analyses a ON a.id = e.analysis_id WHERE e.expires_at <= ? AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l WHERE l.action = 'legal_hold' AND ((l.resource_type = 'analysis' AND l.resource_id = e.analysis_id) OR (l.resource_type = 'document' AND l.resource_id = a.document_id)))",
  ).bind(nowIso).all();
  for (const row of expiredExports.results || []) if (row.r2_key) await env.RESUME_BUCKET.delete(row.r2_key);
  await env.DB.prepare("DELETE FROM exports WHERE expires_at <= ? AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l JOIN analyses a ON a.id = exports.analysis_id WHERE l.action = 'legal_hold' AND ((l.resource_type = 'analysis' AND l.resource_id = exports.analysis_id) OR (l.resource_type = 'document' AND l.resource_id = a.document_id)))").bind(nowIso).run();
  const expiredResumes = await env.DB.prepare(
    "SELECT d.r2_key FROM resume_documents d WHERE d.delete_at <= ? AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l WHERE l.action = 'legal_hold' AND ((l.resource_type = 'document' AND l.resource_id = d.id) OR (l.resource_type = 'analysis' AND EXISTS (SELECT 1 FROM analyses a WHERE a.document_id = d.id AND a.id = l.resource_id))))",
  ).bind(nowIso).all();
  for (const row of expiredResumes.results || []) if (row.r2_key) await env.RESUME_BUCKET.delete(row.r2_key);
  await env.DB.prepare("DELETE FROM resume_documents WHERE delete_at <= ? AND NOT EXISTS (SELECT 1 FROM resume_audit_logs l WHERE l.action = 'legal_hold' AND ((l.resource_type = 'document' AND l.resource_id = resume_documents.id) OR (l.resource_type = 'analysis' AND EXISTS (SELECT 1 FROM analyses a WHERE a.document_id = resume_documents.id AND a.id = l.resource_id))))").bind(nowIso).run();
  await env.DB.prepare('DELETE FROM resume_idempotency_keys WHERE created_at < ?').bind(resumeIdempotencyCutoff).run();

  await env.DB.prepare('DELETE FROM assessments WHERE created_at < ?').bind(assessmentCutoff).run();
  await env.DB.prepare('DELETE FROM oauth_states WHERE expires_at < ?').bind(Math.floor(now.getTime() / 1000)).run();
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(authCutoff).run();
  await env.DB.prepare('DELETE FROM idempotency_keys WHERE created_at < ?').bind(idempotencyCutoff).run();
  await env.DB.prepare("DELETE FROM stripe_webhook_events WHERE updated_at < ? AND status IN ('processed', 'failed')").bind(webhookCutoff).run();
}

const worker = {
  fetch(request, env, ctx) {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/_feedback/notify') return handleFeedbackNotificationRelay(request, env);
    if (pathname === '/api/feedback') return env.FEEDBACK_SERVICE.fetch(request);
    return nextWorker.fetch(request, env, ctx).then((response) => {
      if (!response.headers.get('content-type')?.includes('text/html')) return response;
      return new HTMLRewriter()
        .on('head', { element(head) { head.append('<link rel="stylesheet" href="/feedback-widget.css">', { html: true }); } })
        .on('body', { element(body) { body.append('<script src="/feedback-widget.js" defer></script>', { html: true }); } })
        .transform(response);
    });
  },
  scheduled(controller, env, ctx) {
    // Blog's five-minute branch is isolated from the frozen 03:17 maintenance branch.
    if (controller.cron === '*/5 * * * *') {
      ctx.waitUntil(processBlogSchedules(env));
      return;
    }
    if (controller.cron !== '17 3 * * *') return;
    ctx.waitUntil(Promise.all([
      cleanupExpiredData(env),
      cleanupGrowthData(env),
      cleanupResumeBuilderData(env),
      processRefundOutboxBatch(env),
      auditEntitlementConsistency(env),
    ]));
  },
};

export default worker;
