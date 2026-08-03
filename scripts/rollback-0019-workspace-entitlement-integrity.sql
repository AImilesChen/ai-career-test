-- Reverse 0019 data repair and constraints. Run only after taking a fresh D1 backup.
UPDATE growth_action_plans
SET duration_days=(SELECT old_plan_days FROM entitlement_consistency_audit a WHERE a.plan_id=growth_action_plans.id ORDER BY a.id DESC LIMIT 1),
    expires_local_date=(SELECT old_plan_expires_local_date FROM entitlement_consistency_audit a WHERE a.plan_id=growth_action_plans.id ORDER BY a.id DESC LIMIT 1),
    expiry_at=(SELECT old_plan_expiry FROM entitlement_consistency_audit a WHERE a.plan_id=growth_action_plans.id ORDER BY a.id DESC LIMIT 1),
    status=(SELECT old_plan_status FROM entitlement_consistency_audit a WHERE a.plan_id=growth_action_plans.id ORDER BY a.id DESC LIMIT 1),
    updated_at=datetime('now')
WHERE id IN (SELECT plan_id FROM entitlement_consistency_audit WHERE repair_code IN ('align_resume_pack_plan_to_activation_v1','quarantine_invalid_resume_pack_activation_v1'));
DROP TRIGGER IF EXISTS orders_addon_family_insert_guard;
DROP TRIGGER IF EXISTS orders_addon_family_update_guard;
DROP TRIGGER IF EXISTS growth_activation_order_family_guard;
DROP TRIGGER IF EXISTS growth_activation_order_family_update_guard;
DROP TRIGGER IF EXISTS orders_entitlement_revoke_cascade;
-- Keep entitlement_consistency_audit as immutable rollback evidence.
