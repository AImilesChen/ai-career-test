type BlogWorkerStatement = {
  bind(...values: unknown[]): BlogWorkerStatement;
  all(): Promise<{ results?: Array<Record<string, unknown>> }>;
  first(): Promise<Record<string, unknown> | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
type BlogWorkerEnv = { DB: { prepare(sql: string): BlogWorkerStatement } };

export async function processBlogSchedules(env: BlogWorkerEnv, now = new Date()) {
  const due = await env.DB.prepare("SELECT id,scheduled_revision_id,schedule_attempts,published_at,status FROM blog_posts WHERE (status='scheduled' OR (status='published' AND working_status='scheduled')) AND scheduled_at<=? AND scheduled_revision_id IS NOT NULL ORDER BY scheduled_at LIMIT 25")
    .bind(now.toISOString()).all();
  for (const post of due.results || []) {
    try {
      const revision = await env.DB.prepare("SELECT id FROM blog_revisions WHERE id=? AND post_id=? AND status='scheduled'").bind(post.scheduled_revision_id, post.id).first();
      if (!revision) throw new Error('scheduled_revision_missing');
      const changed = await env.DB.prepare("UPDATE blog_posts SET status='published',working_status=NULL,published_revision_id=scheduled_revision_id,working_revision_id=NULL,locked_slug=COALESCE(locked_slug,slug),published_at=COALESCE(published_at,?),republished_at=CASE WHEN published_at IS NULL THEN NULL ELSE ? END,scheduled_revision_id=NULL,scheduled_at=NULL,schedule_attempts=0,updated_at=? WHERE id=? AND (status='scheduled' OR (status='published' AND working_status='scheduled')) AND scheduled_revision_id=?")
        .bind(now.toISOString(), now.toISOString(), now.toISOString(), post.id, post.scheduled_revision_id).run();
      if (changed.meta?.changes) {
        await env.DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'scheduled_publish','post',?,?,?)")
          .bind(crypto.randomUUID(), 'blog-cron', post.id, JSON.stringify({ revision_id: post.scheduled_revision_id }), now.toISOString()).run();
      }
    } catch (error) {
      const attempts = Number(post.schedule_attempts || 0) + 1;
      await env.DB.prepare("UPDATE blog_posts SET schedule_attempts=?,status=CASE WHEN ?>=3 AND status='scheduled' THEN 'in_review' ELSE status END,working_status=CASE WHEN ?>=3 AND status='published' THEN 'in_review' ELSE working_status END,scheduled_at=CASE WHEN ?>=3 THEN NULL ELSE scheduled_at END,scheduled_revision_id=CASE WHEN ?>=3 THEN NULL ELSE scheduled_revision_id END WHERE id=? AND (status='scheduled' OR (status='published' AND working_status='scheduled')) AND scheduled_revision_id=?")
        .bind(attempts, attempts, attempts, attempts, attempts, post.id, post.scheduled_revision_id).run();
      await env.DB.prepare("INSERT INTO blog_audit_log(id,actor_user_id,action,resource_type,resource_id,metadata_json,created_at) VALUES(?,?,'scheduled_publish_failed','post',?,?,?)")
        .bind(crypto.randomUUID(), 'blog-cron', post.id, JSON.stringify({ revision_id: post.scheduled_revision_id, attempts, alert: attempts >= 3, error: error instanceof Error ? error.message : 'unknown' }), now.toISOString()).run();
    }
  }
}
