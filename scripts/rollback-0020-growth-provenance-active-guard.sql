DROP TRIGGER IF EXISTS growth_share_active_plan_guard;
DROP TRIGGER IF EXISTS growth_weekly_review_active_plan_update_guard;
DROP TRIGGER IF EXISTS growth_weekly_review_active_plan_guard;
DROP TRIGGER IF EXISTS growth_checkin_active_plan_guard;
DROP TRIGGER IF EXISTS growth_plan_active_order_update_guard;
DROP TRIGGER IF EXISTS growth_plan_active_order_guard;
DROP TRIGGER IF EXISTS growth_activation_order_family_update_guard;
DROP TRIGGER IF EXISTS growth_activation_order_family_guard;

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
