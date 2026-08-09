import { env } from './env';

type Statement = { bind(...values: unknown[]): Statement };
type RevocationDb<T extends Statement = Statement> = { prepare(sql: string): T; batch(statements: T[]): Promise<unknown> };

/** Shared order-scoped Coach revocation statements for webhook, synchronous and worker refunds. */
export function coachRevocationStatements<T extends Statement>(db: Pick<RevocationDb<T>, 'prepare'>, orderId: string, now: string): T[] {
  return [
    db.prepare(`UPDATE coach_questions SET status='cancelled',session_state='revoked',answer=NULL,follow_up_answer=NULL,updated_at=?
      WHERE order_id=? AND COALESCE(session_state,'')<>'revoked'`).bind(now, orderId),
    db.prepare(`UPDATE coach_session_actions SET status='revoked',response_json=NULL,updated_at=?
      WHERE order_id=? AND status<>'revoked'`).bind(now, orderId),
    db.prepare(`INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id)
      SELECT assessment_id,user_id FROM orders WHERE id=? AND plan IN ('report','resume')`).bind(orderId),
    db.prepare(`UPDATE coach_ledgers SET
        used_count=MIN(5,(SELECT COUNT(*) FROM coach_questions q
          WHERE q.assessment_id=coach_ledgers.assessment_id AND q.user_id=coach_ledgers.user_id
            AND q.status='answered' AND COALESCE(q.session_state,'')<>'revoked')),
        reserved_count=MIN(5,(SELECT COUNT(*) FROM coach_questions q
          WHERE q.assessment_id=coach_ledgers.assessment_id AND q.user_id=coach_ledgers.user_id
            AND q.status='processing' AND (q.session_state='generating' OR q.session_state IS NULL))),
        status=CASE WHEN EXISTS (
          SELECT 1 FROM orders active
          WHERE active.assessment_id=coach_ledgers.assessment_id AND active.user_id=coach_ledgers.user_id
            AND active.plan IN ('report','resume') AND active.status='fulfilled' AND active.entitlement='active'
        ) THEN 'active' ELSE 'frozen' END,
        updated_at=?
      WHERE (assessment_id,user_id)=(SELECT assessment_id,user_id FROM orders WHERE id=? AND plan IN ('report','resume'))`).bind(now, orderId),
    db.prepare(`DELETE FROM coach_ledger_context
      WHERE (assessment_id,user_id)=(SELECT assessment_id,user_id FROM orders WHERE id=? AND plan IN ('report','resume'))`).bind(orderId),
  ] as T[];
}

/**
 * Revoke only sessions belonging to one report order. The assessment ledger is frozen only after
 * its final active fulfilled report is gone. The batch closes refund-during-generation races.
 */
export async function revokeCoachForOrder(orderId: string, db = env().DB, now = new Date().toISOString()) {
  await (db as unknown as RevocationDb).batch(coachRevocationStatements(db as unknown as RevocationDb, orderId, now));
}
