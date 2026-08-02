import { env } from './env';
import { dueLocalDate, zonedLocalMidnightUtc } from './growth';

type Db = ReturnType<typeof env>['DB'];

type ActivationInput = {
  durationDays: number;
  startLocalDate: string;
  expiresLocalDate: string;
  timezone: string;
};

type PlanInput = { id: string } | null;

export type GrowthUpgradeStatus =
  | { state: 'ready_to_activate'; allowanceDays: 90 }
  | { state: 'active'; allowanceDays: 90; expiresLocalDate: string; planId: string };

export type GrowthUpgradePlan =
  | { state: 'ready_to_activate'; allowanceDays: 90; mutation: 'none' }
  | { state: 'active'; allowanceDays: 90; expiresLocalDate: string; planId: string; mutation: 'none' | 'upgrade_existing' };

export function planGrowthUpgrade(activation: ActivationInput | null, plan: PlanInput): GrowthUpgradePlan {
  if (!activation || !plan) return { state: 'ready_to_activate', allowanceDays: 90, mutation: 'none' };
  const expiresLocalDate = activation.durationDays === 90
    ? activation.expiresLocalDate
    : dueLocalDate(activation.startLocalDate, 90);
  return {
    state: 'active',
    allowanceDays: 90,
    expiresLocalDate,
    planId: plan.id,
    mutation: activation.durationDays === 90 ? 'none' : 'upgrade_existing',
  };
}

type AddonRow = {
  user_id: string;
  assessment_id: string;
  original_order_id: string;
};

type ActivationRow = {
  source_snapshot_json: string;
  duration_days: number;
  timezone: string;
  start_local_date: string;
  expires_local_date: string;
  plan_id: string | null;
};

async function addonOrder(orderId: string, db: Db): Promise<AddonRow | null> {
  const row = await db.prepare(`SELECT user_id,assessment_id,original_order_id FROM orders
    WHERE id=? AND plan='report_to_resume_addon' AND entitlement='active' AND status IN ('paid','fulfilled')`)
    .bind(orderId).first();
  return (row as AddonRow | null) ?? null;
}

async function originalContext(addon: AddonRow, db: Db): Promise<ActivationRow | null> {
  const row = await db.prepare(`SELECT ga.source_snapshot_json,ga.duration_days,ga.timezone,ga.start_local_date,ga.expires_local_date,p.id AS plan_id
    FROM growth_entitlement_activations ga
    JOIN orders original ON original.id=ga.source_order_id AND original.user_id=ga.user_id
      AND original.plan='report' AND original.status='fulfilled' AND original.entitlement='active'
    LEFT JOIN growth_action_plans p ON p.user_id=ga.user_id AND p.source_order_id=ga.source_order_id
      AND p.source_assessment_id=ga.source_assessment_id AND p.status NOT IN ('deleted','deletion_requested')
    WHERE ga.user_id=? AND ga.source_order_id=? AND ga.source_assessment_id=?
    ORDER BY ga.activated_at DESC,p.updated_at DESC LIMIT 1`)
    .bind(addon.user_id, addon.original_order_id, addon.assessment_id).first();
  return (row as ActivationRow | null) ?? null;
}

export async function getGrowthUpgradeStatus(userId: string, assessmentId: string, addonOrderId: string, db: Db = env().DB): Promise<GrowthUpgradeStatus> {
  const row = await db.prepare(`SELECT ga.expires_local_date,p.id AS plan_id FROM growth_entitlement_activations ga
    JOIN orders addon ON addon.id=ga.source_order_id AND addon.user_id=ga.user_id
      AND addon.plan='report_to_resume_addon' AND addon.status='fulfilled' AND addon.entitlement='active'
    JOIN growth_action_plans p ON p.user_id=ga.user_id AND p.source_order_id=addon.original_order_id
      AND p.source_assessment_id=ga.source_assessment_id AND p.duration_days=90
      AND p.status NOT IN ('deleted','deletion_requested')
    WHERE ga.user_id=? AND ga.source_assessment_id=? AND ga.source_order_id=? AND ga.duration_days=90
      AND ga.expiry_at>?
    LIMIT 1`).bind(userId, assessmentId, addonOrderId, new Date().toISOString()).first();
  const active = row as { expires_local_date: string; plan_id: string } | null;
  return active
    ? { state: 'active', allowanceDays: 90, expiresLocalDate: active.expires_local_date, planId: active.plan_id }
    : { state: 'ready_to_activate', allowanceDays: 90 };
}

export async function reconcileGrowthUpgrade(orderId: string, db: Db = env().DB): Promise<GrowthUpgradeStatus | null> {
  const addon = await addonOrder(orderId, db);
  if (!addon?.user_id || !addon.assessment_id || !addon.original_order_id) return null;
  const context = await originalContext(addon, db);
  const planned = planGrowthUpgrade(context ? {
    durationDays: Number(context.duration_days),
    startLocalDate: context.start_local_date,
    expiresLocalDate: context.expires_local_date,
    timezone: context.timezone,
  } : null, context?.plan_id ? { id: context.plan_id } : null);
  const at = new Date().toISOString();
  const fulfill = db.prepare(`UPDATE orders SET status='fulfilled',entitlement='active',fulfilled_at=COALESCE(fulfilled_at,?),updated_at=?
    WHERE id=? AND plan='report_to_resume_addon' AND status IN ('paid','fulfilled') AND entitlement='active'`)
    .bind(at, at, orderId);
  if (planned.state !== 'active' || planned.mutation !== 'upgrade_existing' || !context?.plan_id) {
    await fulfill.run();
    return planned.state === 'ready_to_activate'
      ? { state: 'ready_to_activate', allowanceDays: 90 }
      : { state: 'active', allowanceDays: 90, expiresLocalDate: planned.expiresLocalDate, planId: planned.planId };
  }

  const expiryAt = zonedLocalMidnightUtc(planned.expiresLocalDate, context.timezone);
  const deleteAt = zonedLocalMidnightUtc(dueLocalDate(planned.expiresLocalDate, 14), context.timezone);
  const activeGuard = `EXISTS (SELECT 1 FROM orders addon JOIN orders original ON original.id=addon.original_order_id
    WHERE addon.id=? AND addon.user_id=? AND addon.assessment_id=? AND addon.plan='report_to_resume_addon'
      AND addon.status='fulfilled' AND addon.entitlement='active'
      AND original.id=? AND original.user_id=addon.user_id AND original.assessment_id=addon.assessment_id
      AND original.plan='report' AND original.status='fulfilled' AND original.entitlement='active')`;
  const payableGuard = activeGuard.replace("addon.status='fulfilled'", "addon.status IN ('paid','fulfilled')");
  await db.batch([
    db.prepare(`UPDATE growth_action_plans SET duration_days=90,expires_local_date=?,expiry_at=?,delete_at=?,
        status=CASE WHEN status='archived_readonly' THEN 'active' ELSE status END,updated_at=?
      WHERE id=? AND user_id=? AND source_order_id=? AND source_assessment_id=? AND duration_days IN (30,90)
        AND status NOT IN ('deleted','deletion_requested') AND ${payableGuard}`).bind(
      planned.expiresLocalDate, expiryAt, deleteAt, at, context.plan_id, addon.user_id, addon.original_order_id, addon.assessment_id,
      orderId, addon.user_id, addon.assessment_id, addon.original_order_id,
    ),
    db.prepare(`INSERT INTO growth_idempotency_keys (scope,key,request_hash,lease_token,status,created_at,updated_at)
      SELECT ?,?,'guard','guard','invalid',?,? WHERE NOT EXISTS (
        SELECT 1 FROM growth_action_plans WHERE id=? AND user_id=? AND source_order_id=?
          AND source_assessment_id=? AND duration_days=90 AND updated_at=?
      )`).bind(`guard:growth-upgrade:${crypto.randomUUID()}`, 'guard', at, at,
      context.plan_id, addon.user_id, addon.original_order_id, addon.assessment_id, at),
    fulfill,
    db.prepare(`INSERT OR IGNORE INTO growth_entitlement_consumptions (user_id,source_order_id,consumed_at)
      SELECT ?,?,? WHERE ${activeGuard}`).bind(addon.user_id, orderId, at, orderId, addon.user_id, addon.assessment_id, addon.original_order_id),
    db.prepare(`INSERT OR IGNORE INTO growth_entitlement_activations
      (user_id,source_order_id,source_assessment_id,source_snapshot_json,duration_days,timezone,start_local_date,expires_local_date,expiry_at,delete_at,activated_at)
      SELECT ?,?,?,?,90,?,?,?,?,?,? WHERE ${activeGuard}`).bind(
      addon.user_id, orderId, addon.assessment_id, context.source_snapshot_json, context.timezone,
      context.start_local_date, planned.expiresLocalDate, expiryAt, deleteAt, at,
      orderId, addon.user_id, addon.assessment_id, addon.original_order_id,
    ),
  ]);
  return getGrowthUpgradeStatus(addon.user_id, addon.assessment_id, orderId, db);
}

export async function downgradeGrowthUpgrade(orderId: string, db: Db = env().DB): Promise<void> {
  const row = await db.prepare(`SELECT addon.user_id,addon.assessment_id,addon.original_order_id,ga.expires_local_date,ga.expiry_at,ga.delete_at
    FROM orders addon JOIN growth_entitlement_activations ga ON ga.user_id=addon.user_id AND ga.source_order_id=addon.original_order_id
    WHERE addon.id=? AND addon.plan='report_to_resume_addon' LIMIT 1`).bind(orderId).first();
  const context = row as (AddonRow & { expires_local_date: string; expiry_at: string; delete_at: string }) | null;
  const at = new Date().toISOString();
  if (!context) {
    await db.prepare("UPDATE orders SET entitlement='revoked',status='refunded',updated_at=? WHERE id=?").bind(at, orderId).run();
    return;
  }
  await db.batch([
    db.prepare("UPDATE orders SET entitlement='revoked',status='refunded',updated_at=? WHERE id=? AND plan='report_to_resume_addon'").bind(at, orderId),
    db.prepare(`UPDATE growth_action_plans SET duration_days=30,expires_local_date=?,expiry_at=?,delete_at=?,
        status=CASE WHEN status='active' AND ? >= ? THEN 'archived_readonly' ELSE status END,updated_at=?
      WHERE user_id=? AND source_order_id=? AND source_assessment_id=? AND duration_days=90
        AND EXISTS (SELECT 1 FROM orders WHERE id=? AND status='refunded' AND entitlement='revoked')`).bind(
      context.expires_local_date, context.expiry_at, context.delete_at, at, context.expiry_at, at,
      context.user_id, context.original_order_id, context.assessment_id, orderId,
    ),
  ]);
}
