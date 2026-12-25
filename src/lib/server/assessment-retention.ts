type Database = {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<unknown>;
      all(): Promise<{ results?: Array<Record<string, unknown>> }>;
    };
  };
};

// Use the same policy in the Worker cron and in the maintenance runner.
// Delay R2 I/O until D1 has durably recorded the intent. No changes to order clocks.
export async function cleanupAssessmentData(
  db: Database,
  bucket: { delete(key: string): Promise<unknown> },
  now: Date,
  retirePaidData = true,
) {
  const cutoff = new Date(now.getTime() - 30 * 86400000).toISOString();
  const epoch = Math.floor(now.getTime() / 1000);
  const timestamp = now.toISOString();
  // Fail before any deletion when the retention migration is absent.
  const installed = await db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type='trigger'
    AND name='queue_detached_report'`,
    )
    .bind()
    .all();
  if (!installed.results?.length) throw new Error('retention_migration_required');

  if (retirePaidData) {
    await db
      .prepare(
        `UPDATE report_jobs SET r2_key=NULL, message='report_retention_expired'
    WHERE id IN (SELECT id FROM report_jobs WHERE status='ready' AND r2_key IS NOT NULL
      AND updated_at < ? AND created_at < ? AND COALESCE(delivered_at,updated_at) < ?
      ORDER BY updated_at,id LIMIT 100)`,
      )
      .bind(cutoff, cutoff, cutoff)
      .run();

    // Raw answers are unnecessary for an order. Keep only aggregate signals for
    // purchased features, including plans that have not yet been activated.
    await db
      .prepare(
        `UPDATE assessments SET answers='{}' WHERE created_at < ? AND answers<>'{}'
    AND EXISTS (SELECT 1 FROM orders o WHERE o.assessment_id=assessments.id)`,
      )
      .bind(cutoff)
      .run();
    await db
      .prepare(
        `UPDATE assessments SET result_json=NULL, totals='{}', matches='[]', strongest=''
    WHERE created_at < ? AND (result_json IS NOT NULL OR matches<>'[]' OR totals<>'{}')
    AND EXISTS (SELECT 1 FROM orders o WHERE o.assessment_id=assessments.id)
    AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.assessment_id=assessments.id
      AND (o.entitlement='active' OR o.status NOT IN ('refunded','failed')))
    AND NOT EXISTS (SELECT 1 FROM report_jobs r WHERE r.assessment_id=assessments.id AND r.r2_key IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM growth_action_plans p WHERE p.source_assessment_id=assessments.id)`,
      )
      .bind(cutoff)
      .run();
  }
  await db
    .prepare(
      `DELETE FROM assessments WHERE created_at < ?
    AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.assessment_id=assessments.id)
    AND NOT EXISTS (SELECT 1 FROM growth_action_plans p WHERE p.source_assessment_id=assessments.id)
    AND NOT EXISTS (SELECT 1 FROM growth_entitlement_activations ga WHERE ga.source_assessment_id=assessments.id)
    AND NOT EXISTS (SELECT 1 FROM report_jobs r WHERE r.assessment_id=assessments.id
      AND (r.r2_key IS NOT NULL OR r.status IN ('queued','generating','retry_wait')))`,
    )
    .bind(cutoff)
    .run();
  await db.prepare('DELETE FROM assessment_drafts WHERE updated_at < ?').bind(cutoff).run();
  await db
    .prepare(
      `UPDATE sessions SET expires_at=0, csrf_token='', email=NULL, name=NULL, picture=NULL
    WHERE expires_at<=? AND (expires_at<>0 OR csrf_token<>'' OR email IS NOT NULL OR name IS NOT NULL OR picture IS NOT NULL)
    AND EXISTS (SELECT 1 FROM assessments a WHERE a.session_id=sessions.id)`,
    )
    .bind(epoch)
    .run();
  await db
    .prepare(
      `DELETE FROM sessions WHERE expires_at<=?
    AND (NOT EXISTS (SELECT 1 FROM assessments a WHERE a.session_id=sessions.id)
      OR EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='assessments'
      AND lower(sql) LIKE '%session_id text references sessions(id) on delete set null%'))`,
    )
    .bind(epoch)
    .run();

  if (!retirePaidData) return 0;
  const queue = await db
    .prepare(
      `SELECT r2_key FROM report_object_deletions d
    WHERE NOT EXISTS (SELECT 1 FROM report_jobs r WHERE r.r2_key=d.r2_key)
    ORDER BY attempts, queued_at LIMIT 100`,
    )
    .bind()
    .all();
  let removed = 0;
  for (const row of queue.results || []) {
    const key = String(row.r2_key || '');
    if (!key) continue;
    try {
      await bucket.delete(key);
      await db.prepare('DELETE FROM report_object_deletions WHERE r2_key=?').bind(key).run();
      removed++;
    } catch {
      await db
        .prepare('UPDATE report_object_deletions SET attempts=attempts+1,queued_at=? WHERE r2_key=?')
        .bind(timestamp, key)
        .run();
    }
  }
  return removed;
}
