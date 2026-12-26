import { env } from './env';
import { fulfillOrder } from './orders';
import { getReportJobByOrderId, processReportJob, retryReportJob } from './reports';
import { processRefundOutbox, recordTerminalReportFailure } from './commerce-remediation';

// Only new jobs created after a verified Stripe checkout have this prefix.
// A browser request and a scheduled run may overlap. The claim in processReportJob is atomic.
const pending = `SELECT j.order_id FROM report_jobs j JOIN orders o ON o.id = j.order_id
  WHERE j.id GLOB 'job_r5_*' AND j.assessment_id = o.assessment_id
    AND o.status = 'paid' AND o.entitlement = 'active' AND o.plan IN ('report','resume')
    AND (j.status IN ('queued','retry_wait') OR (j.status = 'ready' AND j.r2_key IS NOT NULL)
      OR (j.status = 'generating' AND j.updated_at < ?))`;

function expiredBefore() {
  return new Date(Date.now() - 6 * 60_000).toISOString();
}

export async function deliverPaidReport(orderId: string) {
  const db = env().DB;
  if (!await db.prepare(pending + ' AND j.order_id = ?').bind(expiredBefore(),orderId).first()) return;
  const job = await getReportJobByOrderId(orderId);
  if (!job?.id.startsWith('job_r5_')) return;
  if (job.status === 'ready' && job.r2Key) {
    await fulfillOrder(orderId);
    return;
  }
  if (job.status === 'generating') {
    // Account for an interrupted handler once and bound recovery by the existing attempt limit.
    const claim = await db.prepare(`UPDATE report_jobs SET updated_at=?
      WHERE id=? AND status='generating' AND updated_at=? AND updated_at < ?
        AND EXISTS (SELECT 1 FROM orders o WHERE o.id=report_jobs.order_id AND o.status='paid'
          AND o.entitlement='active' AND o.assessment_id=report_jobs.assessment_id)`)
      .bind(new Date().toISOString(),job.id,job.updatedAt,expiredBefore()).run();
    if (!claim.meta?.changes) return;
    const interrupted = await recordTerminalReportFailure(orderId,job.id,'report_interrupted');
    if (interrupted.refundQueued) { await processRefundOutbox(orderId); return; }
  }
  const next = job.status === 'queued' ? job : await retryReportJob(job.id);
  if (!next || next.status !== 'queued') return;
  try {
    const completed = await processReportJob(next);
    if (completed.status === 'ready' && completed.r2Key) await fulfillOrder(orderId);
  } catch (error) {
    const latest = await getReportJobByOrderId(orderId);
    if (latest?.status === 'failed_final') await processRefundOutbox(orderId);
    else if (latest?.status !== 'retry_wait') throw error;
  }
}

export async function drainPaidReports() {
  const result = await env().DB.prepare(pending + ' ORDER BY j.updated_at,j.id LIMIT 4')
    .bind(expiredBefore()).all();
  // Each order is independent. Retryable failures wait for the next tick.
  await Promise.all((result.results || []).map((row: { order_id: string }) => deliverPaidReport(row.order_id)));
}
