-- 0020: fail closed if activation/plan provenance no longer points to an active fulfilled order.
DROP TRIGGER IF EXISTS growth_activation_order_family_guard;
DROP TRIGGER IF EXISTS growth_activation_order_family_update_guard;

CREATE TRIGGER growth_activation_order_family_guard
BEFORE INSERT ON growth_entitlement_activations
WHEN NOT EXISTS (
  SELECT 1 FROM orders entitlement_order LEFT JOIN orders base ON entitlement_order.original_order_id=base.id
  WHERE entitlement_order.id=NEW.source_order_id AND entitlement_order.user_id=NEW.user_id
    AND entitlement_order.assessment_id=NEW.source_assessment_id
    AND entitlement_order.status='fulfilled' AND entitlement_order.entitlement='active'
    AND entitlement_order.plan IN ('report','resume','report_to_resume_addon')
    AND (entitlement_order.plan IN ('report','resume') OR (base.id IS NOT NULL AND base.user_id=NEW.user_id AND base.assessment_id=NEW.source_assessment_id AND base.plan='report' AND base.status='fulfilled' AND base.entitlement='active'))
)
BEGIN SELECT RAISE(ABORT,'inactive_activation_order_family'); END;

CREATE TRIGGER growth_activation_order_family_update_guard
BEFORE UPDATE OF user_id,source_order_id,source_assessment_id ON growth_entitlement_activations
WHEN NOT EXISTS (
  SELECT 1 FROM orders entitlement_order LEFT JOIN orders base ON entitlement_order.original_order_id=base.id
  WHERE entitlement_order.id=NEW.source_order_id AND entitlement_order.user_id=NEW.user_id
    AND entitlement_order.assessment_id=NEW.source_assessment_id
    AND entitlement_order.status='fulfilled' AND entitlement_order.entitlement='active'
    AND entitlement_order.plan IN ('report','resume','report_to_resume_addon')
    AND (entitlement_order.plan IN ('report','resume') OR (base.id IS NOT NULL AND base.user_id=NEW.user_id AND base.assessment_id=NEW.source_assessment_id AND base.plan='report' AND base.status='fulfilled' AND base.entitlement='active'))
)
BEGIN SELECT RAISE(ABORT,'inactive_activation_order_family'); END;

CREATE TRIGGER growth_plan_active_order_guard
BEFORE INSERT ON growth_action_plans
WHEN NOT EXISTS (
  SELECT 1 FROM orders source_order
  WHERE source_order.id=NEW.source_order_id AND source_order.user_id=NEW.user_id
    AND source_order.assessment_id=NEW.source_assessment_id
    AND source_order.plan IN ('report','resume')
    AND source_order.status='fulfilled' AND source_order.entitlement='active'
)
BEGIN SELECT RAISE(ABORT,'inactive_growth_plan_order'); END;

CREATE TRIGGER growth_plan_active_order_update_guard
BEFORE UPDATE ON growth_action_plans
WHEN NEW.status NOT IN ('revoked_locked','archived_readonly','deletion_requested','deleted') AND NOT EXISTS (
  SELECT 1 FROM orders source_order
  WHERE source_order.id=NEW.source_order_id AND source_order.user_id=NEW.user_id
    AND source_order.assessment_id=NEW.source_assessment_id
    AND source_order.plan IN ('report','resume')
    AND source_order.status='fulfilled' AND source_order.entitlement='active'
)
BEGIN SELECT RAISE(ABORT,'inactive_growth_plan_order'); END;

CREATE TRIGGER growth_checkin_active_plan_guard
BEFORE INSERT ON growth_checkins
WHEN NOT EXISTS (
  SELECT 1 FROM growth_action_plans plan JOIN orders source_order ON source_order.id=plan.source_order_id
  WHERE plan.id=NEW.plan_id AND plan.user_id=NEW.user_id
    AND plan.status NOT IN ('revoked_locked','archived_readonly','deletion_requested','deleted')
    AND source_order.user_id=NEW.user_id AND source_order.status='fulfilled' AND source_order.entitlement='active'
)
BEGIN SELECT RAISE(ABORT,'inactive_growth_plan'); END;

CREATE TRIGGER growth_weekly_review_active_plan_guard
BEFORE INSERT ON growth_weekly_reviews
WHEN NOT EXISTS (
  SELECT 1 FROM growth_action_plans plan JOIN orders source_order ON source_order.id=plan.source_order_id
  WHERE plan.id=NEW.plan_id AND plan.user_id=NEW.user_id
    AND plan.status NOT IN ('revoked_locked','archived_readonly','deletion_requested','deleted')
    AND source_order.user_id=NEW.user_id AND source_order.status='fulfilled' AND source_order.entitlement='active'
)
BEGIN SELECT RAISE(ABORT,'inactive_growth_plan'); END;

CREATE TRIGGER growth_weekly_review_active_plan_update_guard
BEFORE UPDATE ON growth_weekly_reviews
WHEN NOT EXISTS (
  SELECT 1 FROM growth_action_plans plan JOIN orders source_order ON source_order.id=plan.source_order_id
  WHERE plan.id=NEW.plan_id AND plan.user_id=NEW.user_id
    AND plan.status NOT IN ('revoked_locked','archived_readonly','deletion_requested','deleted')
    AND source_order.user_id=NEW.user_id AND source_order.status='fulfilled' AND source_order.entitlement='active'
)
BEGIN SELECT RAISE(ABORT,'inactive_growth_plan'); END;

CREATE TRIGGER growth_share_active_plan_guard
BEFORE INSERT ON growth_share_events
WHEN NOT EXISTS (
  SELECT 1 FROM growth_action_plans plan JOIN orders source_order ON source_order.id=plan.source_order_id
  WHERE plan.id=NEW.plan_id AND plan.user_id=NEW.user_id
    AND plan.status NOT IN ('revoked_locked','archived_readonly','deletion_requested','deleted')
    AND source_order.user_id=NEW.user_id AND source_order.status='fulfilled' AND source_order.entitlement='active'
)
BEGIN SELECT RAISE(ABORT,'inactive_growth_plan'); END;
