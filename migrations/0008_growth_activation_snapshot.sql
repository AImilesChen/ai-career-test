-- Add immutable activation snapshots and make weekly-review retention cleanup cascade-safe.
-- This migration intentionally follows the already-published 0007 instead of rewriting it.

CREATE TABLE growth_entitlement_consumptions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  consumed_at TEXT NOT NULL,
  PRIMARY KEY(user_id, source_order_id)
);
CREATE UNIQUE INDEX idx_growth_consumption_order ON growth_entitlement_consumptions(source_order_id);

INSERT OR IGNORE INTO growth_entitlement_consumptions (user_id, source_order_id, consumed_at)
SELECT user_id, source_order_id, activated_at
FROM growth_entitlement_activations;

ALTER TABLE growth_entitlement_activations
  ADD COLUMN source_snapshot_json TEXT NOT NULL DEFAULT '{}';

-- Prefer the still-private Assessment source when it remains within retention.
UPDATE growth_entitlement_activations
SET source_snapshot_json = COALESCE(
  (
    SELECT json_object(
      'assessmentId', a.id,
      'matches', json(CASE WHEN json_valid(a.matches) THEN a.matches ELSE '[]' END),
      'strongest', a.strongest,
      'resultJson', json(CASE WHEN json_valid(a.result_json) THEN a.result_json ELSE '{}' END),
      'algorithmVersion', a.algorithm_version,
      'dataVersion', a.data_version
    )
    FROM assessments a
    WHERE a.id = growth_entitlement_activations.source_assessment_id
  ),
  (
    -- Every activation is created with a plan. This fallback preserves the frozen
    -- selected career if the short-lived Assessment row was already removed.
    SELECT json_object(
      'assessmentId', p.source_assessment_id,
      'matches', json_array(json_extract(p.source_snapshot_json, '$.targetCareer')),
      'strongest', json_extract(p.source_snapshot_json, '$.strongestBucket'),
      'resultJson', json_object(),
      'algorithmVersion', json_extract(p.source_snapshot_json, '$.assessmentVersion'),
      'dataVersion', json_extract(p.source_snapshot_json, '$.assessmentVersion')
    )
    FROM growth_action_plans p
    WHERE p.user_id = growth_entitlement_activations.user_id
      AND p.source_order_id = growth_entitlement_activations.source_order_id
    ORDER BY p.created_at
    LIMIT 1
  ),
  '{}'
);

CREATE TABLE growth_weekly_reviews_v2 (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES growth_action_plans(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_index INTEGER NOT NULL CHECK(week_index BETWEEN 1 AND 14),
  week_start TEXT NOT NULL,
  completed_actions TEXT NOT NULL CHECK(length(completed_actions) BETWEEN 1 AND 500),
  obstacle_tags_json TEXT NOT NULL CHECK(length(obstacle_tags_json) BETWEEN 2 AND 500),
  private_reflection TEXT NOT NULL CHECK(length(private_reflection) <= 500),
  next_action_id TEXT NOT NULL REFERENCES growth_action_items(id) ON DELETE CASCADE,
  confirmed INTEGER NOT NULL CHECK(confirmed=1),
  submitted_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(plan_id, week_index)
);

INSERT INTO growth_weekly_reviews_v2 (
  id, plan_id, user_id, week_index, week_start, completed_actions,
  obstacle_tags_json, private_reflection, next_action_id, confirmed,
  submitted_at, version, created_at, updated_at
)
SELECT
  id, plan_id, user_id, week_index, week_start, completed_actions,
  obstacle_tags_json, private_reflection, next_action_id, confirmed,
  submitted_at, version, created_at, updated_at
FROM growth_weekly_reviews;

DROP TABLE growth_weekly_reviews;
ALTER TABLE growth_weekly_reviews_v2 RENAME TO growth_weekly_reviews;

PRAGMA foreign_key_check;
