-- P0-P2 entitlement integrity: audit and repair resume-pack activation/plan drift,
-- reject invalid add-on order families, and enforce fail-closed refund cascading.
CREATE TABLE entitlement_consistency_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  repair_code TEXT NOT NULL,
  user_id TEXT NOT NULL,
  assessment_id TEXT,
  activation_order_id TEXT,
  plan_id TEXT,
  old_activation_days INTEGER,
  old_activation_expiry TEXT,
  old_plan_days INTEGER,
  old_plan_expires_local_date TEXT,
  old_plan_expiry TEXT,
  old_plan_status TEXT,
  repaired_at TEXT NOT NULL
);
CREATE INDEX idx_entitlement_consistency_audit_repair ON entitlement_consistency_audit(repair_code,repaired_at);

INSERT INTO entitlement_consistency_audit(
  repair_code,user_id,assessment_id,activation_order_id,plan_id,
  old_activation_days,old_activation_expiry,old_plan_days,old_plan_expires_local_date,old_plan_expiry,old_plan_status,repaired_at
)
SELECT CASE WHEN a.duration_days=90 THEN 'align_resume_pack_plan_to_activation_v1'
    ELSE 'quarantine_invalid_resume_pack_activation_v1' END,
  a.user_id,a.source_assessment_id,a.source_order_id,p.id,
  a.duration_days,a.expiry_at,p.duration_days,p.expires_local_date,p.expiry_at,p.status,datetime('now')
FROM growth_entitlement_activations a
JOIN orders entitlement_order ON entitlement_order.id=a.source_order_id
JOIN growth_action_plans p ON p.user_id=a.user_id
  AND p.source_assessment_id=a.source_assessment_id
  AND p.source_order_id=CASE WHEN entitlement_order.plan='report_to_resume_addon' THEN entitlement_order.original_order_id ELSE entitlement_order.id END
WHERE entitlement_order.plan IN ('resume','report_to_resume_addon')
  AND entitlement_order.status='fulfilled' AND entitlement_order.entitlement='active'
  AND p.status IN ('draft','active','paused')
  AND (a.duration_days<>90 OR p.duration_days<>90 OR p.duration_days<>a.duration_days
    OR p.expires_local_date<>a.expires_local_date OR p.expiry_at<>a.expiry_at);

UPDATE growth_action_plans
SET duration_days=(SELECT a.duration_days FROM entitlement_consistency_audit audit
  JOIN growth_entitlement_activations a ON a.source_order_id=audit.activation_order_id AND a.user_id=audit.user_id
  WHERE audit.repair_code='align_resume_pack_plan_to_activation_v1' AND audit.plan_id=growth_action_plans.id
  ORDER BY audit.id DESC LIMIT 1),
    expiry_at=(SELECT a.expiry_at FROM entitlement_consistency_audit audit
  JOIN growth_entitlement_activations a ON a.source_order_id=audit.activation_order_id AND a.user_id=audit.user_id
  WHERE audit.repair_code='align_resume_pack_plan_to_activation_v1' AND audit.plan_id=growth_action_plans.id
  ORDER BY audit.id DESC LIMIT 1),
    expires_local_date=(SELECT a.expires_local_date FROM entitlement_consistency_audit audit
  JOIN growth_entitlement_activations a ON a.source_order_id=audit.activation_order_id AND a.user_id=audit.user_id
  WHERE audit.repair_code='align_resume_pack_plan_to_activation_v1' AND audit.plan_id=growth_action_plans.id
  ORDER BY audit.id DESC LIMIT 1),
    updated_at=datetime('now')
WHERE id IN (SELECT plan_id FROM entitlement_consistency_audit WHERE repair_code='align_resume_pack_plan_to_activation_v1');

UPDATE growth_action_plans
SET status='revoked_locked',updated_at=datetime('now')
WHERE id IN (SELECT plan_id FROM entitlement_consistency_audit WHERE repair_code='quarantine_invalid_resume_pack_activation_v1');

CREATE TRIGGER orders_addon_family_insert_guard
BEFORE INSERT ON orders
WHEN NEW.plan='report_to_resume_addon' AND NOT EXISTS (
  SELECT 1 FROM orders base WHERE base.id=NEW.original_order_id AND base.user_id=NEW.user_id
    AND base.assessment_id=NEW.assessment_id AND base.plan='report'
)
BEGIN SELECT RAISE(ABORT,'invalid_addon_order_family'); END;

CREATE TRIGGER orders_addon_family_update_guard
BEFORE UPDATE OF original_order_id,user_id,assessment_id,plan ON orders
WHEN NEW.plan='report_to_resume_addon' AND NOT EXISTS (
  SELECT 1 FROM orders base WHERE base.id=NEW.original_order_id AND base.user_id=NEW.user_id
    AND base.assessment_id=NEW.assessment_id AND base.plan='report'
)
BEGIN SELECT RAISE(ABORT,'invalid_addon_order_family'); END;

CREATE TRIGGER growth_activation_order_family_guard
BEFORE INSERT ON growth_entitlement_activations
WHEN NOT EXISTS (
  SELECT 1 FROM orders entitlement_order LEFT JOIN orders base ON entitlement_order.original_order_id=base.id
  WHERE entitlement_order.id=NEW.source_order_id AND entitlement_order.user_id=NEW.user_id
    AND entitlement_order.assessment_id=NEW.source_assessment_id
    AND entitlement_order.plan IN ('report','resume','report_to_resume_addon')
    AND (entitlement_order.plan IN ('report','resume') OR (base.id IS NOT NULL AND base.user_id=NEW.user_id AND base.assessment_id=NEW.source_assessment_id AND base.plan='report'))
)
BEGIN SELECT RAISE(ABORT,'invalid_activation_order_family'); END;

CREATE TRIGGER growth_activation_order_family_update_guard
BEFORE UPDATE OF user_id,source_order_id,source_assessment_id ON growth_entitlement_activations
WHEN NOT EXISTS (
  SELECT 1 FROM orders entitlement_order LEFT JOIN orders base ON entitlement_order.original_order_id=base.id
  WHERE entitlement_order.id=NEW.source_order_id AND entitlement_order.user_id=NEW.user_id
    AND entitlement_order.assessment_id=NEW.source_assessment_id
    AND entitlement_order.plan IN ('report','resume','report_to_resume_addon')
    AND (entitlement_order.plan IN ('report','resume') OR (base.id IS NOT NULL AND base.user_id=NEW.user_id AND base.assessment_id=NEW.source_assessment_id AND base.plan='report'))
)
BEGIN SELECT RAISE(ABORT,'invalid_activation_order_family'); END;

CREATE TRIGGER orders_entitlement_revoke_cascade
AFTER UPDATE OF entitlement ON orders
WHEN OLD.entitlement='active' AND NEW.entitlement='revoked'
BEGIN
  UPDATE growth_action_plans
    SET duration_days=(SELECT duration_days FROM growth_entitlement_activations
          WHERE user_id=NEW.user_id AND source_order_id=NEW.original_order_id AND source_assessment_id=NEW.assessment_id LIMIT 1),
        expires_local_date=(SELECT expires_local_date FROM growth_entitlement_activations
          WHERE user_id=NEW.user_id AND source_order_id=NEW.original_order_id AND source_assessment_id=NEW.assessment_id LIMIT 1),
        expiry_at=(SELECT expiry_at FROM growth_entitlement_activations
          WHERE user_id=NEW.user_id AND source_order_id=NEW.original_order_id AND source_assessment_id=NEW.assessment_id LIMIT 1),
        status=CASE WHEN status='active' AND NEW.updated_at >= (SELECT expiry_at FROM growth_entitlement_activations
          WHERE user_id=NEW.user_id AND source_order_id=NEW.original_order_id AND source_assessment_id=NEW.assessment_id LIMIT 1)
          THEN 'archived_readonly' ELSE status END,
        updated_at=NEW.updated_at
    WHERE NEW.plan='report_to_resume_addon' AND source_order_id=NEW.original_order_id
      AND user_id=NEW.user_id AND source_assessment_id=NEW.assessment_id
      AND EXISTS (SELECT 1 FROM growth_entitlement_activations
        WHERE user_id=NEW.user_id AND source_order_id=NEW.original_order_id AND source_assessment_id=NEW.assessment_id);
  UPDATE growth_action_plans SET status='revoked_locked',updated_at=NEW.updated_at
    WHERE NEW.plan IN ('report','resume') AND status IN ('draft','active','paused') AND source_order_id=NEW.id;
  INSERT OR IGNORE INTO refund_outbox
    (id,order_id,report_job_id,reason,status,attempts,stripe_refund_id,last_error_code,next_attempt_at,created_at,updated_at)
    SELECT 'rfnd_cascade_'||lower(hex(randomblob(16))),dependent.id,NULL,'base_order_revoked','pending',0,NULL,NULL,NULL,NEW.updated_at,NEW.updated_at
    FROM orders dependent
    WHERE NEW.plan='report' AND dependent.original_order_id=NEW.id AND dependent.plan='report_to_resume_addon'
      AND dependent.status IN ('checkout_pending','processing','paid','fulfilled');
  UPDATE orders SET entitlement='revoked',updated_at=NEW.updated_at
    WHERE NEW.plan='report' AND original_order_id=NEW.id AND plan='report_to_resume_addon' AND entitlement='active';
  UPDATE growth_action_plans SET status='revoked_locked',updated_at=NEW.updated_at
    WHERE NEW.plan='report' AND status IN ('draft','active','paused') AND source_order_id=NEW.id;
END;
