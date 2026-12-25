import type { env } from './env';
import { ADDON_WINDOW_MS } from './commerce-remediation';

type Db = ReturnType<typeof env>['DB'];
type Plan = 'report' | 'resume' | 'report_to_resume_addon';
type Order = {
  plan: Plan;
  status: string;
  entitlement: string;
  fulfilled_at: string | null;
  checkout_session_id: string;
  original_order_id: string | null;
};
type Session = { status: string; url: string | null };
type Decision =
  | 'already_owned'
  | 'upgrade_available'
  | 'prior_checkout_processing'
  | 'create'
  | { url: string };

// The client idempotency key alone cannot serialize two tabs or two product choices.
export async function checkoutGate(db: Db, user: string, assessment: string, epoch: number) {
  const key = 'purchase-gate:' + JSON.stringify([user, assessment]);
  const token = crypto.randomUUID();
  const result = await db
    .prepare(
      `INSERT INTO idempotency_keys(key,created_at,status,claim_token) VALUES (?,?,102,?)
    ON CONFLICT(key) DO UPDATE SET created_at=excluded.created_at,claim_token=excluded.claim_token
    WHERE idempotency_keys.created_at<=?`,
    )
    .bind(key, epoch, token, epoch - 120)
    .run();
  if (!result.meta?.changes) return null;
  return async () => {
    await db.prepare('DELETE FROM idempotency_keys WHERE key=? AND claim_token=?').bind(key, token).run();
  };
}

export async function checkoutDecision(
  db: Db,
  user: string,
  assessment: string,
  plan: Plan,
  original: string | undefined,
  inspect: (id: string) => Promise<Session | null>,
  expire: (id: string) => Promise<unknown>,
  now = Date.now(),
): Promise<Decision> {
  const lookup = async (): Promise<Order[]> =>
    (
      await db
        .prepare(
          `SELECT plan,status,entitlement,fulfilled_at,checkout_session_id,original_order_id FROM orders
    WHERE user_id=? AND assessment_id=? AND status IN ('checkout_pending','processing','paid','fulfilled')
    ORDER BY created_at DESC,id DESC`,
        )
        .bind(user, assessment)
        .all()
    ).results || [];
  const orders = await lookup();
  const owned = (rows: Order[]) => {
    if (rows.some((r) => r.status === 'paid' || r.status === 'processing'))
      return 'prior_checkout_processing';
    const active = rows.filter((r) => r.status === 'fulfilled' && r.entitlement === 'active');
    if (active.some((r) => r.plan !== 'report' || plan === 'report')) return 'already_owned';
    if (
      plan === 'resume' &&
      active.some((r) => r.fulfilled_at && now <= Date.parse(r.fulfilled_at) + ADDON_WINDOW_MS)
    )
      return 'upgrade_available';
    return null;
  };
  const blocked = owned(orders);
  if (blocked) return blocked;
  let open: Session | null = null;
  const pending = orders.filter((row) => row.status === 'checkout_pending');
  for (const row of pending) {
    const state = await inspect(row.checkout_session_id);
    if (state?.status === 'expired') {
      await expire(row.checkout_session_id);
      continue;
    }
    if (
      state?.status !== 'open' ||
      !state.url ||
      row.plan !== plan ||
      open ||
      (plan === 'report_to_resume_addon' && row.original_order_id !== original)
    )
      return 'prior_checkout_processing';
    open = state;
  }
  if (pending.length) {
    const after = await lookup();
    const settled = owned(after);
    if (settled) return settled;
    if (after.filter((row) => row.status === 'checkout_pending').length !== (open ? 1 : 0))
      return 'prior_checkout_processing';
  }
  return open?.url ? { url: open.url } : 'create';
}
