// Thin entrypoint around the generated OpenNext worker. Run `npm run cf:build`
// before Wrangler so `.open-next/worker.js` exists.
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
  await env.DB.prepare('DELETE FROM assessments WHERE created_at < ?').bind(assessmentCutoff).run();
  await env.DB.prepare('DELETE FROM oauth_states WHERE expires_at < ?').bind(Math.floor(now.getTime() / 1000)).run();
  await env.DB.prepare(
    `UPDATE sessions SET user_id = NULL, email = NULL, name = NULL, picture = NULL, updated_at = ?
     WHERE expires_at < ? AND EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)`,
  ).bind(authCutoff, authCutoff).run();
  await env.DB.prepare(
    'DELETE FROM sessions WHERE expires_at < ? AND NOT EXISTS (SELECT 1 FROM orders WHERE orders.session_id = sessions.id)',
  ).bind(authCutoff).run();
  await env.DB.prepare('DELETE FROM idempotency_keys WHERE created_at < ?').bind(idempotencyCutoff).run();
  await env.DB.prepare("DELETE FROM stripe_webhook_events WHERE updated_at < ? AND status IN ('processed', 'failed')").bind(webhookCutoff).run();
}

const worker = {
  fetch: nextWorker.fetch.bind(nextWorker),
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(cleanupExpiredData(env));
  },
};

export default worker;
