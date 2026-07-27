-- Career Growth additive schema. Existing product, commerce, OAuth, and entitlement tables are untouched.
PRAGMA foreign_keys = ON;

CREATE TABLE growth_idempotency_keys (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  lease_token TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('processing','completed')),
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(scope, key)
);
CREATE INDEX idx_growth_idempotency_updated ON growth_idempotency_keys(updated_at);

CREATE TABLE growth_rate_limits (
  user_key TEXT NOT NULL,
  action_code TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_key, action_code, window_start)
);

CREATE TABLE growth_entitlement_activations (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  source_assessment_id TEXT REFERENCES assessments(id) ON DELETE SET NULL,
  duration_days INTEGER NOT NULL CHECK(duration_days IN (30,90)),
  timezone TEXT NOT NULL,
  start_local_date TEXT NOT NULL,
  expires_local_date TEXT NOT NULL,
  expiry_at TEXT NOT NULL,
  delete_at TEXT NOT NULL,
  activated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, source_order_id)
);
CREATE INDEX idx_growth_activation_owner ON growth_entitlement_activations(user_id, expiry_at);

CREATE TABLE growth_action_plans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  source_assessment_id TEXT REFERENCES assessments(id) ON DELETE SET NULL,
  source_assessment_version TEXT NOT NULL,
  source_assessment_hash TEXT NOT NULL CHECK(length(source_assessment_hash)=64),
  source_snapshot_json TEXT NOT NULL,
  target_career_id TEXT NOT NULL,
  target_career_label TEXT NOT NULL,
  duration_days INTEGER NOT NULL CHECK(duration_days IN (30,90)),
  cadence TEXT NOT NULL CHECK(cadence IN ('balanced','focused')),
  timezone TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','active','paused','completed','archived_readonly','revoked_locked','deletion_requested','deleted')),
  template_version TEXT NOT NULL,
  plan_version INTEGER NOT NULL DEFAULT 1 CHECK(plan_version > 0),
  start_local_date TEXT NOT NULL,
  expires_local_date TEXT NOT NULL,
  expiry_at TEXT NOT NULL,
  delete_at TEXT NOT NULL,
  lifecycle_version TEXT NOT NULL DEFAULT 'growth-lifecycle-v1',
  started_at TEXT,
  completed_at TEXT,
  deletion_requested_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_growth_plans_owner ON growth_action_plans(user_id, created_at);
CREATE UNIQUE INDEX idx_growth_one_active_plan ON growth_action_plans(user_id) WHERE status='active';

CREATE TABLE growth_action_items (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES growth_action_plans(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  phase TEXT NOT NULL CHECK(phase IN ('orient','prepare','practice','apply','review')),
  title TEXT NOT NULL,
  rationale_code TEXT NOT NULL,
  due_local_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('not_started','in_progress','done','skipped')),
  status_reason TEXT,
  evidence_policy TEXT NOT NULL CHECK(evidence_policy='private_optional'),
  plan_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(plan_id, plan_version, sequence)
);
CREATE INDEX idx_growth_items_plan ON growth_action_items(plan_id, plan_version, sequence);

CREATE TABLE growth_checkins (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES growth_action_plans(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES growth_action_items(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  timezone TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK(action_type IN ('not_started','in_progress','done','skipped')),
  obstacle_code TEXT CHECK(obstacle_code IS NULL OR obstacle_code IN ('time','clarity','materials','confidence','other')),
  private_note TEXT CHECK(private_note IS NULL OR length(private_note) <= 280),
  idempotency_key TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, plan_id, item_id, local_date),
  UNIQUE(user_id, plan_id, item_id, idempotency_key)
);
CREATE INDEX idx_growth_checkins_plan_date ON growth_checkins(plan_id, local_date);

CREATE TABLE growth_weekly_reviews (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES growth_action_plans(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_index INTEGER NOT NULL CHECK(week_index BETWEEN 1 AND 14),
  week_start TEXT NOT NULL,
  completed_actions TEXT NOT NULL CHECK(length(completed_actions) BETWEEN 1 AND 500),
  obstacle_tags_json TEXT NOT NULL CHECK(length(obstacle_tags_json) BETWEEN 2 AND 500),
  private_reflection TEXT NOT NULL CHECK(length(private_reflection) <= 500),
  next_action_id TEXT NOT NULL REFERENCES growth_action_items(id) ON DELETE RESTRICT,
  confirmed INTEGER NOT NULL CHECK(confirmed=1),
  submitted_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(plan_id, week_index)
);

CREATE TABLE growth_metric_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES growth_action_plans(id) ON DELETE CASCADE,
  metrics_version TEXT NOT NULL,
  as_of_local_date TEXT NOT NULL,
  action_progress INTEGER NOT NULL CHECK(action_progress BETWEEN 0 AND 100),
  action_progress_status TEXT NOT NULL CHECK(action_progress_status='informational_only'),
  momentum INTEGER NOT NULL CHECK(momentum BETWEEN 0 AND 100),
  momentum_status TEXT NOT NULL CHECK(momentum_status='informational_only'),
  eligible_items INTEGER NOT NULL,
  completed_items INTEGER NOT NULL,
  active_days INTEGER NOT NULL,
  eligible_momentum_days INTEGER NOT NULL,
  excluded_paused_days INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_growth_metrics_plan ON growth_metric_snapshots(plan_id, created_at);

CREATE TABLE growth_achievements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES growth_action_plans(id) ON DELETE CASCADE,
  badge_code TEXT NOT NULL CHECK(badge_code IN ('first_checkin','first_week_review','plan_30_complete','plan_90_complete')),
  criteria_version TEXT NOT NULL,
  awarded_from_metric_snapshot_id TEXT NOT NULL REFERENCES growth_metric_snapshots(id) ON DELETE CASCADE,
  earned_at TEXT NOT NULL,
  revoked_at TEXT,
  UNIQUE(user_id, plan_id, badge_code)
);

CREATE TABLE growth_library_status (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK(target_type IN ('career','interview')),
  target_id TEXT NOT NULL,
  saved_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, target_type, target_id)
);
CREATE INDEX idx_growth_library_owner ON growth_library_status(user_id, target_type);

CREATE TABLE growth_share_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES growth_action_plans(id) ON DELETE CASCADE,
  share_token_hash TEXT NOT NULL UNIQUE CHECK(length(share_token_hash)=64),
  card_schema_version TEXT NOT NULL CHECK(card_schema_version='growth-share-v1'),
  channel TEXT NOT NULL CHECK(channel IN ('link','web_share','linkedin','x','facebook','reddit')),
  allowed_fields_json TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  preview_confirmation_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  share_slot INTEGER NOT NULL CHECK(share_slot BETWEEN 1 AND 5),
  purge_status TEXT NOT NULL CHECK(purge_status IN ('not_required','pending','completed','failed'))
);
CREATE INDEX idx_growth_share_owner ON growth_share_events(user_id, created_at);
CREATE INDEX idx_growth_share_expiry ON growth_share_events(expires_at, revoked_at);
CREATE UNIQUE INDEX idx_growth_share_active_slot ON growth_share_events(user_id, share_slot) WHERE revoked_at IS NULL;

CREATE TABLE growth_career_content (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('guide','checklist','course_link','tool','article')),
  summary TEXT NOT NULL,
  career_tags_json TEXT NOT NULL,
  skill_tags_json TEXT NOT NULL,
  source_url TEXT CHECK(source_url IS NULL OR source_url LIKE 'http://%' OR source_url LIKE 'https://%'),
  source_name TEXT,
  license_attribution_note TEXT NOT NULL,
  content_owner TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en-US',
  content_version TEXT NOT NULL,
  review_status TEXT NOT NULL CHECK(review_status IN ('in_review','reviewed','updated','unavailable')),
  published_at TEXT,
  offline_at TEXT,
  reviewed_at TEXT NOT NULL,
  next_review_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE growth_interview_questions (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  content_group TEXT NOT NULL CHECK(content_group IN ('common_questions','star_structure_prompts','role_preparation_checklists','before_interview_self_check','after_interview_self_check')),
  summary TEXT NOT NULL,
  career_tags_json TEXT NOT NULL,
  competency_tags_json TEXT NOT NULL,
  intent TEXT NOT NULL,
  structure TEXT NOT NULL,
  example TEXT NOT NULL,
  pitfalls TEXT NOT NULL,
  followups TEXT NOT NULL,
  source_copyright_note TEXT NOT NULL,
  content_version TEXT NOT NULL,
  review_status TEXT NOT NULL CHECK(review_status IN ('in_review','reviewed','updated','unavailable')),
  published_at TEXT,
  reviewed_at TEXT NOT NULL,
  next_review_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE growth_audit_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  action_code TEXT NOT NULL,
  outcome_code TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_growth_audit_resource ON growth_audit_events(resource_type, resource_id, created_at);

-- Curated libraries intentionally start empty. Publishing requires a separately reviewed
-- editorial record with source/rights metadata; development must not manufacture approval.
PRAGMA foreign_key_check;
