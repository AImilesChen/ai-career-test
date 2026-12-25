-- Production schema definitions observed on 2026-12-25 UTC.
-- Local regression fixture only. Contains no production data.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  picture TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  email TEXT,
  name TEXT,
  picture TEXT,
  csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  return_to TEXT NOT NULL,
  csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE assessment_drafts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  answers TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE "assessments" (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    answers TEXT NOT NULL, totals TEXT NOT NULL, strongest TEXT NOT NULL, matches TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, result_json TEXT, algorithm_version TEXT, data_version TEXT
  );

CREATE TABLE rate_limits (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
);

CREATE TABLE idempotency_keys (
  key TEXT PRIMARY KEY,
  status INTEGER,
  response TEXT,
  created_at INTEGER NOT NULL
, claim_token TEXT, stripe_token TEXT, stripe_expires_at INTEGER, stripe_original_order_id TEXT);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  source TEXT NOT NULL,
  payload TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE resume_documents (
  id TEXT PRIMARY KEY,
  owner_session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  anonymous_scan_key_hash TEXT,
  r2_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  declared_mime TEXT NOT NULL,
  detected_mime TEXT,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0 AND size_bytes <= 10485760),
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('upload_ready','uploading','quarantined','parsing','parsed','parse_failed','delete_queued','deleted')),
  parser_version TEXT,
  safe_error_code TEXT,
  page_count INTEGER,
  parsed_text_bytes INTEGER,
  parsed_text TEXT,
  delete_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE parse_jobs (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('queued','parsing','ready','failed')),
  parser_version TEXT NOT NULL,
  safe_error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE job_descriptions (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL,
  encrypted_text TEXT NOT NULL,
  normalized_hash TEXT NOT NULL,
  requirements_json TEXT NOT NULL,
  delete_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE analyses (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
  owner_session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  anonymous_scan_key_hash TEXT,
  status TEXT NOT NULL CHECK(status IN ('scan_ready','no_jd_result','jd_mapped_result','delete_queued','deleted')),
  diagnostic_json TEXT NOT NULL,
  rules_version TEXT NOT NULL,
  source_checksum TEXT NOT NULL,
  requires_pack INTEGER NOT NULL DEFAULT 0 CHECK(requires_pack IN (0, 1)),
  delete_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE evidence_mappings (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  jd_requirement_id TEXT,
  resume_span_ids TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('supported','missing_wording','missing_evidence','ambiguous')),
  rationale TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE suggestions (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  source_span_ids TEXT NOT NULL,
  jd_requirement_ids TEXT NOT NULL,
  source_text TEXT NOT NULL,
  proposed_text TEXT NOT NULL,
  rationale TEXT NOT NULL,
  decision TEXT NOT NULL DEFAULT 'proposed' CHECK(decision IN ('proposed','accepted','rejected')),
  policy_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  decided_at TEXT
);

CREATE TABLE versions (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  parent_version_id TEXT REFERENCES versions(id) ON DELETE SET NULL,
  content_hash TEXT NOT NULL,
  content_text TEXT NOT NULL,
  accepted_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('version_ready','rescanned','exported','revoked','deleted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE resume_usage_ledger (
  subject_key TEXT PRIMARY KEY,
  anonymous_scans_used INTEGER NOT NULL DEFAULT 0,
  role_slots_used INTEGER NOT NULL DEFAULT 0,
  tailoring_used INTEGER NOT NULL DEFAULT 0,
  rescans_used INTEGER NOT NULL DEFAULT 0,
  exports_used INTEGER NOT NULL DEFAULT 0,
  entitlement_status TEXT NOT NULL DEFAULT 'none' CHECK(entitlement_status IN ('none','active','revoked')),
  updated_at TEXT NOT NULL
, allowance_order_id TEXT, ats_scans_used INTEGER NOT NULL DEFAULT 0, ats_scans_limit INTEGER NOT NULL DEFAULT 4 CHECK (ats_scans_limit >= 4));

CREATE TABLE deletion_jobs (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL UNIQUE REFERENCES analyses(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed')),
  requested_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE resume_idempotency_keys (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status INTEGER,
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL, lease_token TEXT,
  PRIMARY KEY(scope, key)
);

CREATE TABLE resume_audit_logs (
  id TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  actor_subject TEXT NOT NULL,
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE resume_object_deletions (
  r2_key TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','completed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE resume_upload_events (
  id TEXT PRIMARY KEY,
  subject_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  checkout_session_id TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL CHECK(plan IN ('report','resume','report_to_resume_addon')),
  session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  assessment_id TEXT REFERENCES assessments(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('checkout_pending','processing','paid','fulfilled','failed','refunded')),
  entitlement TEXT NOT NULL CHECK(entitlement IN ('pending','active','revoked')),
  original_order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  payment_intent_id TEXT UNIQUE,
  fulfilled_at TEXT,
  refund_status TEXT NOT NULL DEFAULT 'none' CHECK(refund_status IN ('none','pending','processing','failed','refunded')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE stripe_webhook_events (
  event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('processing','processed','failed')),
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE report_jobs (
  id TEXT PRIMARY KEY,
  assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK(status IN ('queued','generating','retry_wait','ready','failed','failed_final')),
  message TEXT, r2_key TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK(delivery_status IN ('pending','sent','failed')),
  delivery_error TEXT, delivered_at TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 3),
  next_attempt_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE coach_ledgers (
  assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK(used_count BETWEEN 0 AND 5),
  reserved_count INTEGER NOT NULL DEFAULT 0 CHECK(reserved_count BETWEEN 0 AND 5),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','frozen')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(assessment_id,user_id),
  CHECK(used_count + reserved_count <= 5)
);

CREATE TABLE coach_questions (
  id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, question_hash TEXT NOT NULL, intent_code TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('reserved','processing','answered','failed','cancelled')),
  answer TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, answered_at TEXT, expires_at TEXT NOT NULL, session_state TEXT CHECK(session_state IN ('clarifying','generating','follow_up_available','completed','failed','revoked')), clarification_prompt TEXT, clarification_used INTEGER NOT NULL DEFAULT 0 CHECK(clarification_used IN (0,1)), follow_up_used INTEGER NOT NULL DEFAULT 0 CHECK(follow_up_used IN (0,1)), follow_up_answer TEXT, consumed_at TEXT,
  UNIQUE(assessment_id,idempotency_key,question_hash)
);

CREATE TABLE job_feed_cache (
  cache_key TEXT PRIMARY KEY, provider TEXT NOT NULL CHECK(provider='adzuna'), payload TEXT NOT NULL,
  fetched_at TEXT NOT NULL, expires_at TEXT NOT NULL
);

CREATE TABLE refund_outbox (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  report_job_id TEXT REFERENCES report_jobs(id) ON DELETE SET NULL,
  reason TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','processing','failed','manual_action','refunded')),
  attempts INTEGER NOT NULL DEFAULT 0, stripe_refund_id TEXT UNIQUE, last_error_code TEXT,
  next_attempt_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(order_id,reason)
);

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
  activated_at TEXT NOT NULL, source_snapshot_json TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY(user_id, source_order_id)
);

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

CREATE TABLE growth_entitlement_consumptions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  consumed_at TEXT NOT NULL,
  PRIMARY KEY(user_id, source_order_id)
);

CREATE TABLE "growth_weekly_reviews" (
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

CREATE TABLE journey_targets (
  target_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK(target_type IN ('career','job')),
  career_entry_id TEXT,
  role_title TEXT NOT NULL CHECK(length(role_title)<=160),
  company_name TEXT CHECK(company_name IS NULL OR length(company_name)<=160),
  jd_text TEXT CHECK(jd_text IS NULL OR length(jd_text)<=30000),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
);

CREATE TABLE career_catalog_entries (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, family TEXT NOT NULL,
  summary TEXT NOT NULL, content_json TEXT NOT NULL, region TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','published','offline')),
  reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
, publication_valid INTEGER NOT NULL DEFAULT 0 CHECK (publication_valid IN (0,1)), publication_validated_at TEXT, publication_validation_version INTEGER NOT NULL DEFAULT 1);

CREATE TABLE career_catalog_sources (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES career_catalog_entries(id) ON DELETE CASCADE,
  source_url TEXT NOT NULL, source_title TEXT NOT NULL, license TEXT NOT NULL, source_date TEXT NOT NULL, region TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE career_catalog_reviews (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES career_catalog_entries(id) ON DELETE CASCADE,
  reviewer_id TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')), reviewed_at TEXT NOT NULL, version INTEGER NOT NULL
);

CREATE TABLE career_catalog_relations (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES career_catalog_entries(id) ON DELETE CASCADE,
  related_entry_id TEXT NOT NULL REFERENCES career_catalog_entries(id) ON DELETE CASCADE, relation_type TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE interview_catalog_entries (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, interview_type TEXT NOT NULL,
  career_tags_json TEXT NOT NULL, competency_tags_json TEXT NOT NULL, intent TEXT NOT NULL, structure TEXT NOT NULL,
  evidence_prompts_json TEXT NOT NULL, pitfalls_json TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','published','offline')),
  reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
, publication_valid INTEGER NOT NULL DEFAULT 0 CHECK (publication_valid IN (0,1)), publication_validated_at TEXT, publication_validation_version INTEGER NOT NULL DEFAULT 1);

CREATE TABLE interview_catalog_sources (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES interview_catalog_entries(id) ON DELETE CASCADE,
  source_url TEXT NOT NULL, source_title TEXT NOT NULL, license TEXT NOT NULL, source_date TEXT NOT NULL, region TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE interview_catalog_reviews (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES interview_catalog_entries(id) ON DELETE CASCADE,
  reviewer_id TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')), reviewed_at TEXT NOT NULL, version INTEGER NOT NULL
);

CREATE TABLE interview_catalog_relations (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES interview_catalog_entries(id) ON DELETE CASCADE,
  related_entry_id TEXT NOT NULL REFERENCES interview_catalog_entries(id) ON DELETE CASCADE, relation_type TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE private_interview_practices (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_item_id TEXT REFERENCES interview_catalog_entries(id) ON DELETE SET NULL, catalog_item_version INTEGER,
  status TEXT NOT NULL CHECK(status IN ('draft','active','completed','deletion_requested','deleted')),
  version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
, target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL);

CREATE TABLE private_interview_practice_versions (
  id TEXT PRIMARY KEY, practice_id TEXT NOT NULL REFERENCES private_interview_practices(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, answer_text TEXT NOT NULL CHECK(length(answer_text)<=6000),
  reflection_text TEXT NOT NULL CHECK(length(reflection_text)<=1000), version INTEGER NOT NULL, created_at TEXT NOT NULL,
  UNIQUE(practice_id, version)
);

CREATE TABLE private_interview_practice_events (
  id TEXT PRIMARY KEY, practice_id TEXT NOT NULL REFERENCES private_interview_practices(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_code TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE resume_projects_v2 (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK(length(title)<=160), status TEXT NOT NULL CHECK(status IN ('draft','active','archived','deletion_requested','deleted')),
  version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
, target_career_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL, target_job_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL, draft_write_token TEXT, selected_template TEXT NOT NULL DEFAULT 'modern'
  CHECK (selected_template IN (
    'modern',
    'classic',
    'minimal',
    'executive',
    'tech',
    'career-switcher',
    'graduate',
    'contemporary-clean',
    'sales-impact',
    'project-portfolio',
    'academic-research',
    'one-page-focus'
  )));

CREATE TABLE resume_evidence_items (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  evidence_type TEXT NOT NULL, fact_text TEXT NOT NULL CHECK(length(fact_text)<=4000), source_type TEXT NOT NULL,
  user_asserted INTEGER NOT NULL DEFAULT 0 CHECK(user_asserted IN (0,1)), confirmed INTEGER NOT NULL DEFAULT 0 CHECK(confirmed IN (0,1)), created_at TEXT NOT NULL
, version INTEGER NOT NULL DEFAULT 1, updated_at TEXT, details_json TEXT);

CREATE TABLE resume_sections_v2 (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  section_type TEXT NOT NULL, content_json TEXT NOT NULL, position INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE resume_suggestions_v2 (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  suggestion_text TEXT NOT NULL, evidence_ids_json TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('pending','accepted','rejected')),
  version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE resume_versions_v2 (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_json TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, UNIQUE(project_id, version)
);

CREATE TABLE resume_generation_jobs_v2 (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, response_json TEXT,
  UNIQUE(user_id, idempotency_key)
);

CREATE TABLE journey_usage_ledger (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, module_code TEXT NOT NULL, action_code TEXT NOT NULL,
  resource_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, units INTEGER NOT NULL CHECK(units>=0), status TEXT NOT NULL,
  created_at TEXT NOT NULL, UNIQUE(user_id, module_code, action_code, idempotency_key)
);

CREATE TABLE cover_letter_projects (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, resume_version_id TEXT NOT NULL REFERENCES resume_versions_v2(id), target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  title TEXT NOT NULL, tone TEXT NOT NULL CHECK(tone IN ('professional','concise','warm')), length_code TEXT NOT NULL CHECK(length_code IN ('short','standard')),
  status TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
, selected_evidence_ids_json TEXT NOT NULL DEFAULT '[]', draft_write_token TEXT);

CREATE TABLE cover_letter_sections (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, section_text TEXT NOT NULL, evidence_ids_json TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('pending','accepted','rejected')), version INTEGER NOT NULL DEFAULT 1
, created_at TEXT, updated_at TEXT);

CREATE TABLE cover_letter_suggestions (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  section_id TEXT REFERENCES cover_letter_sections(id) ON DELETE CASCADE, suggestion_text TEXT NOT NULL, evidence_ids_json TEXT NOT NULL, decision TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
, created_at TEXT, updated_at TEXT);

CREATE TABLE cover_letter_versions (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_json TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, UNIQUE(project_id, version)
);

CREATE TABLE cover_letter_generation_jobs (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(user_id,idempotency_key)
);

CREATE TABLE mock_interview_sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  interview_type TEXT NOT NULL, difficulty TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','active','paused','completed','deletion_requested','deleted')),
  current_question INTEGER NOT NULL DEFAULT 0, question_count INTEGER NOT NULL CHECK(question_count BETWEEN 5 AND 8), version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
, career_title TEXT NOT NULL DEFAULT '', completed_at TEXT);

CREATE TABLE mock_interview_questions (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES mock_interview_sessions(id) ON DELETE CASCADE, position INTEGER NOT NULL, prompt_text TEXT NOT NULL, created_at TEXT NOT NULL, question_kind TEXT NOT NULL DEFAULT 'planned'
  CHECK(question_kind IN ('opening','planned','adaptive_follow_up')), parent_question_id TEXT REFERENCES mock_interview_questions(id) ON DELETE SET NULL, UNIQUE(session_id,position)
);

CREATE TABLE mock_interview_answers (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES mock_interview_sessions(id) ON DELETE CASCADE, question_id TEXT NOT NULL REFERENCES mock_interview_questions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, answer_text TEXT NOT NULL CHECK(length(answer_text)<=6000), version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
, updated_at TEXT);

CREATE TABLE mock_interview_feedback (
  id TEXT PRIMARY KEY, answer_id TEXT NOT NULL REFERENCES mock_interview_answers(id) ON DELETE CASCADE, structure_code TEXT NOT NULL, relevance_code TEXT NOT NULL,
  specificity_code TEXT NOT NULL, evidence_quality_code TEXT NOT NULL, evidence_quote TEXT, created_at TEXT NOT NULL
, summary_text TEXT, strengths_json TEXT, improvements_json TEXT);

CREATE TABLE mock_interview_events (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES mock_interview_sessions(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_code TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE mock_interview_jobs (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES mock_interview_sessions(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, operation_code TEXT, response_json TEXT, expires_at TEXT, UNIQUE(user_id,idempotency_key)
);

CREATE TABLE negotiation_cases (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  currency TEXT NOT NULL CHECK(length(currency)=3), pay_period TEXT NOT NULL, role_title TEXT NOT NULL, location TEXT, status TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
, case_name TEXT NOT NULL DEFAULT '', level TEXT);

CREATE TABLE negotiation_offer_components (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  component_type TEXT NOT NULL, amount_minor INTEGER CHECK(amount_minor IS NULL OR typeof(amount_minor)='integer'), currency TEXT NOT NULL CHECK(length(currency)=3), note TEXT, created_at TEXT NOT NULL
, updated_at TEXT);

CREATE TABLE negotiation_priorities (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL, rank INTEGER NOT NULL, ideal_minor INTEGER, minimum_minor INTEGER, currency TEXT NOT NULL CHECK(length(currency)=3), created_at TEXT NOT NULL
, updated_at TEXT);

CREATE TABLE negotiation_scenarios (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_type TEXT NOT NULL CHECK(scenario_type IN ('accept','counter','non_cash')), content_json TEXT NOT NULL, created_at TEXT NOT NULL
, updated_at TEXT, version INTEGER NOT NULL DEFAULT 1);

CREATE TABLE negotiation_scripts (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK(channel IN ('email','phone')), script_text TEXT NOT NULL, user_editable INTEGER NOT NULL DEFAULT 1 CHECK(user_editable=1), created_at TEXT NOT NULL
, updated_at TEXT, version INTEGER NOT NULL DEFAULT 1);

CREATE TABLE negotiation_generation_jobs (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, operation_code TEXT, response_json TEXT, expires_at TEXT, UNIQUE(user_id,idempotency_key)
);

CREATE TABLE journey_task_links (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, source_type TEXT NOT NULL, source_id TEXT NOT NULL,
  growth_plan_id TEXT NOT NULL REFERENCES growth_action_plans(id) ON DELETE CASCADE, growth_action_id TEXT NOT NULL REFERENCES growth_action_items(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 120), created_at TEXT NOT NULL, deleted_at TEXT,
  UNIQUE(user_id,source_type,source_id,growth_action_id)
);

CREATE TABLE journey_task_link_events (
  id TEXT PRIMARY KEY, link_id TEXT NOT NULL REFERENCES journey_task_links(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_code TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE resume_exports_v2 (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES resume_versions_v2(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('ready','expired','revoked','deleted')),
  download_token_hash TEXT NOT NULL,
  download_expires_at TEXT NOT NULL,
  object_delete_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE resume_idempotency_v2 (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  operation TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','completed')),
  lease_token TEXT NOT NULL,
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, idempotency_key)
);

CREATE TABLE resume_lease_fences (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  lease_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  delete_at TEXT NOT NULL
);

CREATE TABLE cover_letter_idempotency (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  operation TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','completed')),
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, idempotency_key)
);

CREATE TABLE cover_letter_exports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES cover_letter_versions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('ready','expired','revoked','deleted')),
  download_token_hash TEXT NOT NULL,
  download_expires_at TEXT NOT NULL,
  object_delete_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE coach_session_actions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('start','clarify','follow_up')),
  payload_hash TEXT NOT NULL,
  session_id TEXT,
  status TEXT NOT NULL CHECK(status IN ('processing','succeeded','failed','revoked')),
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  UNIQUE(user_id,assessment_id,idempotency_key)
);

CREATE TABLE coach_ledger_context (
  assessment_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY(assessment_id,user_id)
);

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

CREATE TABLE job_feed_workspace_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assessment_id TEXT NOT NULL,
  provider_job_id TEXT NOT NULL,
  target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK(length(title) <= 160),
  company_name TEXT NOT NULL CHECK(length(company_name) <= 160),
  location TEXT NOT NULL CHECK(length(location) <= 240),
  description TEXT NOT NULL CHECK(length(description) <= 6000),
  provider_url TEXT,
  posted_at TEXT,
  preference TEXT NOT NULL CHECK(preference IN ('saved','dismissed')),
  application_status TEXT CHECK(application_status IS NULL OR application_status IN ('saved','applied','interviewing','offer','rejected','withdrawn')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, provider_job_id)
);

CREATE TABLE blog_categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, description TEXT NOT NULL, sort_order INTEGER NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1 CHECK(active = 1));

CREATE TABLE blog_posts (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, locked_slug TEXT, excerpt TEXT NOT NULL, content_source TEXT NOT NULL,
 category_id TEXT NOT NULL REFERENCES blog_categories(id), tags_json TEXT NOT NULL DEFAULT '[]', author_name TEXT, author_bio TEXT,
 cover_image_key TEXT, cover_image_alt TEXT, seo_title TEXT COLLATE NOCASE UNIQUE, meta_description TEXT, og_title TEXT, og_description TEXT, og_image_key TEXT,
 primary_query_intent TEXT, intent_conflict_checked_at TEXT, disclaimer TEXT, sources_json TEXT NOT NULL DEFAULT '[]', related_post_ids_json TEXT NOT NULL DEFAULT '[]', related_existing_routes_json TEXT NOT NULL DEFAULT '[]',
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','in_review','scheduled','published','unpublished','archived')), working_status TEXT CHECK(working_status IN ('draft','in_review','scheduled')), version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
 published_revision_id TEXT REFERENCES blog_revisions(id), working_revision_id TEXT REFERENCES blog_revisions(id), scheduled_revision_id TEXT REFERENCES blog_revisions(id), scheduled_at TEXT, schedule_attempts INTEGER NOT NULL DEFAULT 0,
 published_at TEXT, republished_at TEXT, unpublished_at TEXT, unpublished_by TEXT REFERENCES users(id), reviewed_by TEXT REFERENCES users(id), created_by TEXT NOT NULL REFERENCES users(id), updated_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE blog_revisions (id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES blog_posts(id), parent_revision_id TEXT REFERENCES blog_revisions(id), snapshot_json TEXT NOT NULL, status TEXT NOT NULL, target_published_at TEXT, action TEXT NOT NULL, change_summary TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);

CREATE TABLE blog_tags (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE);

CREATE TABLE blog_post_tags (post_id TEXT NOT NULL REFERENCES blog_posts(id), tag_id TEXT NOT NULL REFERENCES blog_tags(id), PRIMARY KEY(post_id, tag_id));

CREATE TABLE blog_media (id TEXT PRIMARY KEY, object_key TEXT NOT NULL UNIQUE CHECK(object_key GLOB 'blog/[0-9][0-9][0-9][0-9]/[0-9][0-9]/*'), mime_type TEXT NOT NULL, byte_size INTEGER NOT NULL, width INTEGER, height INTEGER, alt_text TEXT, uploaded_by TEXT NOT NULL, created_at TEXT NOT NULL);

CREATE TABLE blog_role_assignments (user_id TEXT NOT NULL REFERENCES users(id), role TEXT NOT NULL CHECK(role IN ('editor','publisher','admin')), status TEXT NOT NULL CHECK(status IN ('active','revoked')), granted_by TEXT NOT NULL REFERENCES users(id), granted_at TEXT NOT NULL, revoked_by TEXT REFERENCES users(id), revoked_at TEXT, PRIMARY KEY(user_id, role));

CREATE TABLE blog_audit_log (id TEXT PRIMARY KEY, actor_user_id TEXT NOT NULL, action TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT, metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);

CREATE TABLE blog_idempotency_keys (actor_user_id TEXT NOT NULL, endpoint TEXT NOT NULL, resource_id TEXT NOT NULL DEFAULT '', key TEXT NOT NULL, request_hash TEXT NOT NULL, response_status INTEGER NOT NULL, response_json TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(actor_user_id, endpoint, resource_id, key));

CREATE TABLE resume_allowance_grant_history (
  order_id TEXT PRIMARY KEY,
  subject_key TEXT NOT NULL,
  granted_at TEXT NOT NULL
);

CREATE TABLE exports (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  template TEXT NOT NULL CHECK(template IN (
    'modern','classic','minimal','executive','tech','career-switcher','graduate',
    'contemporary-clean','sales-impact','project-portfolio','academic-research','one-page-focus'
  )),
  format TEXT NOT NULL CHECK(format IN ('pdf','docx')),
  content_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('queued','ready','failed','expired','revoked')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE blog_role_email_grants (
  account_email TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('editor','publisher','admin')),
  status TEXT NOT NULL CHECK(status IN ('pending','activated','revoked')),
  granted_by TEXT NOT NULL REFERENCES users(id),
  granted_at TEXT NOT NULL,
  revoked_by TEXT REFERENCES users(id),
  revoked_at TEXT,
  activated_user_id TEXT REFERENCES users(id),
  activated_at TEXT,
  PRIMARY KEY(account_email, role),
  CHECK(account_email = lower(trim(account_email)))
);

CREATE TABLE blog_publisher_tokens (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL CHECK(length(trim(label)) BETWEEN 1 AND 80),
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash) = 64),
  status TEXT NOT NULL CHECK(status IN ('active','revoked')),
  scopes_json TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_by TEXT REFERENCES users(id),
  revoked_at TEXT,
  rotated_from_id TEXT REFERENCES blog_publisher_tokens(id)
);

CREATE TABLE blog_publisher_operation_guards (
  id TEXT PRIMARY KEY,
  ok INTEGER NOT NULL CHECK(ok = 1)
);

CREATE TABLE blog_publisher_post_owners (
  token_id TEXT NOT NULL REFERENCES blog_publisher_tokens(id),
  post_id TEXT NOT NULL REFERENCES blog_posts(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(token_id, post_id),
  UNIQUE(post_id)
);

CREATE TABLE blog_publisher_rate_limits (
  token_id TEXT NOT NULL REFERENCES blog_publisher_tokens(id),
  window_start TEXT NOT NULL,
  request_count INTEGER NOT NULL CHECK(request_count > 0),
  PRIMARY KEY(token_id, window_start)
);

CREATE TABLE feedback_submissions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('bug', 'suggestion', 'other')),
  message TEXT NOT NULL CHECK(length(trim(message)) BETWEEN 1 AND 2000),
  email TEXT CHECK(email IS NULL OR length(email) BETWEEN 3 AND 254),
  page_path TEXT NOT NULL CHECK(length(page_path) BETWEEN 1 AND 500),
  browser_category TEXT NOT NULL CHECK(length(browser_category) BETWEEN 1 AND 40),
  device_category TEXT NOT NULL CHECK(device_category IN ('desktop', 'mobile', 'tablet', 'unknown')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(idempotency_key) BETWEEN 16 AND 128),
  notification_status TEXT NOT NULL CHECK(notification_status IN ('pending', 'sent', 'failed')),
  notification_provider_id TEXT,
  notification_error_code TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE "d1_migrations"(
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  );

CREATE TABLE resume_health_runs (
    id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL UNIQUE, document_id TEXT NOT NULL, owner_session_id TEXT, owner_user_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('analyzing','ready','partial','failed')),
    ai_status TEXT NOT NULL CHECK (ai_status IN ('not_requested','pending','ready','unavailable','invalid')),
    has_job_description INTEGER NOT NULL DEFAULT 0 CHECK (has_job_description IN (0,1)),
    rules_version TEXT NOT NULL, source_checksum TEXT NOT NULL, context_checksum TEXT NOT NULL, lease_token TEXT NOT NULL,
    summary_json TEXT NOT NULL DEFAULT '{}', delete_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE,
    FOREIGN KEY (document_id) REFERENCES resume_documents(id) ON DELETE CASCADE
  );

CREATE TABLE resume_health_findings (
    id TEXT PRIMARY KEY, run_id TEXT NOT NULL, analysis_id TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('consistency','clarity','chronology','duplication','target_context')),
    severity TEXT NOT NULL CHECK (severity IN ('high','medium','low')),
    code TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, evidence_json TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL CHECK (source IN ('deterministic','ai')), lease_token TEXT NOT NULL, created_at TEXT NOT NULL,
    FOREIGN KEY (run_id) REFERENCES resume_health_runs(id) ON DELETE CASCADE,
    FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
  );

CREATE INDEX idx_users_provider_id ON users(provider_id);

CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);

CREATE INDEX idx_oauth_states_expires_at ON oauth_states(expires_at);

CREATE INDEX idx_assessment_drafts_session ON assessment_drafts(session_id);

CREATE INDEX idx_assessments_session ON assessments(session_id);

CREATE INDEX idx_assessments_user ON assessments(user_id);

CREATE INDEX idx_idempotency_keys_created ON idempotency_keys(created_at);

CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);

CREATE INDEX idx_audit_created ON audit_logs(created_at);

CREATE INDEX idx_resume_documents_owner_session ON resume_documents(owner_session_id);

CREATE INDEX idx_resume_documents_owner_user ON resume_documents(owner_user_id);

CREATE INDEX idx_resume_documents_cleanup ON resume_documents(status, delete_at);

CREATE INDEX idx_parse_jobs_document ON parse_jobs(document_id, created_at);

CREATE INDEX idx_job_descriptions_scan ON job_descriptions(scan_id);

CREATE INDEX idx_analyses_owner_session ON analyses(owner_session_id);

CREATE INDEX idx_analyses_owner_user ON analyses(owner_user_id);

CREATE INDEX idx_evidence_analysis ON evidence_mappings(analysis_id);

CREATE INDEX idx_suggestions_analysis ON suggestions(analysis_id);

CREATE INDEX idx_versions_analysis ON versions(analysis_id);

CREATE INDEX idx_resume_audit_resource ON resume_audit_logs(resource_type, resource_id, created_at);

CREATE INDEX idx_resume_object_deletions_queue ON resume_object_deletions(status, created_at);

CREATE INDEX idx_resume_upload_events_subject ON resume_upload_events(subject_key, created_at);

CREATE INDEX idx_orders_checkout_session ON orders(checkout_session_id);

CREATE INDEX idx_orders_session ON orders(session_id);

CREATE INDEX idx_orders_user ON orders(user_id);

CREATE INDEX idx_orders_assessment ON orders(assessment_id);

CREATE INDEX idx_orders_original ON orders(original_order_id);

CREATE UNIQUE INDEX idx_one_pending_addon_per_base ON orders(original_order_id) WHERE plan='report_to_resume_addon' AND status IN ('checkout_pending','processing','paid','fulfilled');

CREATE INDEX idx_stripe_webhook_events_status_updated ON stripe_webhook_events(status,updated_at);

CREATE INDEX idx_stripe_webhook_events_order ON stripe_webhook_events(order_id);

CREATE INDEX idx_report_jobs_assessment ON report_jobs(assessment_id);

CREATE INDEX idx_report_jobs_order ON report_jobs(order_id);

CREATE UNIQUE INDEX idx_report_jobs_one_per_order ON report_jobs(order_id) WHERE order_id IS NOT NULL;

CREATE INDEX idx_report_jobs_retry ON report_jobs(status,next_attempt_at);

CREATE INDEX idx_coach_questions_owner ON coach_questions(user_id,assessment_id,created_at);

CREATE INDEX idx_coach_questions_retention ON coach_questions(expires_at);

CREATE INDEX idx_job_feed_cache_expiry ON job_feed_cache(expires_at);

CREATE INDEX idx_refund_outbox_work ON refund_outbox(status,next_attempt_at);

CREATE INDEX idx_growth_idempotency_updated ON growth_idempotency_keys(updated_at);

CREATE INDEX idx_growth_activation_owner ON growth_entitlement_activations(user_id, expiry_at);

CREATE INDEX idx_growth_plans_owner ON growth_action_plans(user_id, created_at);

CREATE UNIQUE INDEX idx_growth_one_active_plan ON growth_action_plans(user_id) WHERE status='active';

CREATE INDEX idx_growth_items_plan ON growth_action_items(plan_id, plan_version, sequence);

CREATE INDEX idx_growth_checkins_plan_date ON growth_checkins(plan_id, local_date);

CREATE INDEX idx_growth_metrics_plan ON growth_metric_snapshots(plan_id, created_at);

CREATE INDEX idx_growth_library_owner ON growth_library_status(user_id, target_type);

CREATE INDEX idx_growth_share_owner ON growth_share_events(user_id, created_at);

CREATE INDEX idx_growth_share_expiry ON growth_share_events(expires_at, revoked_at);

CREATE UNIQUE INDEX idx_growth_share_active_slot ON growth_share_events(user_id, share_slot) WHERE revoked_at IS NULL;

CREATE INDEX idx_growth_audit_resource ON growth_audit_events(resource_type, resource_id, created_at);

CREATE UNIQUE INDEX idx_growth_consumption_order ON growth_entitlement_consumptions(source_order_id);

CREATE INDEX idx_journey_targets_owner ON journey_targets(user_id, updated_at);

CREATE INDEX idx_journey_targets_retention ON journey_targets(delete_at);

CREATE INDEX idx_career_catalog_publish ON career_catalog_entries(status, reviewed_at, published_at);

CREATE INDEX idx_career_catalog_source ON career_catalog_sources(entry_id);

CREATE INDEX idx_career_catalog_review ON career_catalog_reviews(entry_id, reviewed_at);

CREATE INDEX idx_interview_catalog_publish ON interview_catalog_entries(status, reviewed_at, published_at);

CREATE INDEX idx_interview_catalog_source ON interview_catalog_sources(entry_id);

CREATE INDEX idx_interview_catalog_review ON interview_catalog_reviews(entry_id, reviewed_at);

CREATE INDEX idx_practice_owner ON private_interview_practices(user_id, updated_at);

CREATE INDEX idx_practice_retention ON private_interview_practices(delete_at);

CREATE INDEX idx_resume_project_owner ON resume_projects_v2(user_id, updated_at);

CREATE INDEX idx_resume_retention ON resume_projects_v2(delete_at);

CREATE INDEX idx_journey_ledger_owner ON journey_usage_ledger(user_id, created_at);

CREATE INDEX idx_cover_owner ON cover_letter_projects(user_id, updated_at);

CREATE INDEX idx_cover_retention ON cover_letter_projects(delete_at);

CREATE INDEX idx_mock_owner ON mock_interview_sessions(user_id, updated_at);

CREATE INDEX idx_mock_retention ON mock_interview_sessions(delete_at);

CREATE INDEX idx_negotiation_owner ON negotiation_cases(user_id, updated_at);

CREATE INDEX idx_negotiation_retention ON negotiation_cases(delete_at);

CREATE INDEX idx_negotiation_scenarios ON negotiation_scenarios(case_id, scenario_type);

CREATE INDEX idx_journey_links_owner ON journey_task_links(user_id, created_at);

CREATE INDEX idx_journey_links_source ON journey_task_links(source_type, source_id);

CREATE INDEX idx_journey_links_action ON journey_task_links(growth_action_id);

CREATE INDEX idx_practice_target ON private_interview_practices(user_id, target_id);

CREATE INDEX idx_resume_projects_v2_targets ON resume_projects_v2(user_id, target_career_id, target_job_id);

CREATE INDEX idx_resume_exports_v2_owner ON resume_exports_v2(user_id, created_at);

CREATE INDEX idx_resume_exports_v2_retention ON resume_exports_v2(object_delete_at, status);

CREATE INDEX idx_resume_idempotency_v2_status ON resume_idempotency_v2(status, updated_at);

CREATE INDEX idx_resume_lease_fences_retention ON resume_lease_fences(delete_at);

CREATE INDEX idx_resume_evidence_confirmation ON resume_evidence_items(user_id, project_id, confirmed, version);

CREATE INDEX idx_cover_letter_idempotency_retention ON cover_letter_idempotency(updated_at);

CREATE INDEX idx_cover_letter_exports_owner ON cover_letter_exports(user_id, created_at);

CREATE INDEX idx_cover_letter_exports_retention ON cover_letter_exports(object_delete_at, status);

CREATE INDEX idx_mock_jobs_expiry ON mock_interview_jobs(expires_at);

CREATE INDEX idx_negotiation_jobs_expiry ON negotiation_generation_jobs(expires_at);

CREATE UNIQUE INDEX idx_mock_answer_once ON mock_interview_answers(user_id, question_id);

CREATE UNIQUE INDEX idx_mock_feedback_once ON mock_interview_feedback(answer_id);

CREATE INDEX idx_coach_sessions_state ON coach_questions(user_id,assessment_id,session_state,expires_at);

CREATE UNIQUE INDEX idx_coach_one_clarifying ON coach_questions(user_id,assessment_id)
  WHERE status='reserved' AND session_state='clarifying';

CREATE INDEX idx_coach_actions_stale ON coach_session_actions(status,updated_at);

CREATE INDEX idx_coach_actions_expiry ON coach_session_actions(expires_at);

CREATE INDEX idx_idempotency_keys_claim_token ON idempotency_keys(key, claim_token);

CREATE UNIQUE INDEX idx_one_addon_per_user_assessment
ON orders(user_id, assessment_id)
WHERE plan = 'report_to_resume_addon'
  AND user_id IS NOT NULL
  AND status IN ('checkout_pending', 'processing', 'paid', 'fulfilled')
  AND entitlement IN ('pending', 'active');

CREATE INDEX idx_entitlement_consistency_audit_repair ON entitlement_consistency_audit(repair_code,repaired_at);

CREATE INDEX idx_job_feed_workspace_owner ON job_feed_workspace_items(user_id, preference, updated_at DESC);

CREATE INDEX idx_mock_question_parent ON mock_interview_questions(parent_question_id);

CREATE INDEX blog_posts_public_idx ON blog_posts(status, published_at DESC, id DESC);

CREATE INDEX blog_revisions_post_idx ON blog_revisions(post_id, created_at DESC);

CREATE INDEX idx_exports_version ON exports(version_id);

CREATE INDEX idx_exports_analysis ON exports(analysis_id);

CREATE INDEX idx_blog_role_email_grants_status_email
  ON blog_role_email_grants(status, account_email);

CREATE INDEX idx_blog_publisher_tokens_status_expiry
  ON blog_publisher_tokens(status, expires_at);

CREATE UNIQUE INDEX idx_blog_publisher_tokens_single_rotation
  ON blog_publisher_tokens(rotated_from_id)
  WHERE rotated_from_id IS NOT NULL;

CREATE INDEX idx_feedback_submissions_created_at
  ON feedback_submissions(created_at DESC);

CREATE INDEX idx_feedback_submissions_notification_status
  ON feedback_submissions(notification_status, created_at);

CREATE INDEX idx_career_catalog_public_group_title ON career_catalog_entries(publication_validation_version, publication_valid, status, offline_at, family, title, id);

CREATE INDEX idx_career_catalog_public_slug ON career_catalog_entries(publication_validation_version, publication_valid, status, offline_at, slug);

CREATE INDEX idx_career_catalog_public_title ON career_catalog_entries(publication_validation_version, publication_valid, status, offline_at, title);

CREATE INDEX idx_interview_catalog_public_group_title ON interview_catalog_entries(publication_validation_version, publication_valid, status, offline_at, interview_type, title, id);

CREATE INDEX idx_interview_catalog_public_slug ON interview_catalog_entries(publication_validation_version, publication_valid, status, offline_at, slug);

CREATE INDEX idx_interview_catalog_public_title ON interview_catalog_entries(publication_validation_version, publication_valid, status, offline_at, title);

CREATE INDEX idx_resume_health_findings_lease ON resume_health_findings(run_id, lease_token);

CREATE INDEX idx_resume_health_findings_run ON resume_health_findings(run_id, severity, created_at);

CREATE INDEX idx_resume_health_runs_owner_session ON resume_health_runs(owner_session_id, updated_at DESC);

CREATE INDEX idx_resume_health_runs_owner_user ON resume_health_runs(owner_user_id, updated_at DESC);

CREATE TRIGGER resume_require_current_lease
BEFORE INSERT ON resume_lease_fences
WHEN NOT EXISTS (
  SELECT 1 FROM resume_idempotency_v2 i
  WHERE i.user_id=NEW.user_id AND i.idempotency_key=NEW.idempotency_key
    AND i.request_hash=NEW.request_hash AND i.lease_token=NEW.lease_token AND i.status='pending'
)
BEGIN SELECT RAISE(ABORT, 'resume_lease_lost'); END;

CREATE TRIGGER coach_p2_mark_answer_context
BEFORE UPDATE OF session_state ON coach_questions
WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state='follow_up_available' AND NEW.status='answered'
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
END;

CREATE TRIGGER coach_p2_block_legacy_ledger_write
BEFORE UPDATE OF used_count,reserved_count ON coach_ledgers
WHEN NOT EXISTS (SELECT 1 FROM coach_ledger_context c WHERE c.assessment_id=OLD.assessment_id AND c.user_id=OLD.user_id)
  AND (
    (NEW.used_count=OLD.used_count AND NEW.reserved_count=OLD.reserved_count+1)
    OR (NEW.reserved_count=OLD.reserved_count-1 AND NEW.used_count IN (OLD.used_count,OLD.used_count+1))
  )
BEGIN
  SELECT RAISE(ABORT,'coach_legacy_worker_cutover');
END;

CREATE TRIGGER coach_p2_block_legacy_question_insert
BEFORE INSERT ON coach_questions
WHEN NEW.session_state IS NULL
BEGIN
  SELECT RAISE(ABORT,'coach_legacy_worker_cutover');
END;

CREATE TRIGGER coach_p2_block_revoked_answer
BEFORE UPDATE OF status,answer ON coach_questions
WHEN OLD.session_state='revoked' AND (NEW.status='answered' OR NEW.answer IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT,'coach_entitlement_revoked');
END;

CREATE TRIGGER coach_p2_consume_after_answer
AFTER UPDATE OF session_state ON coach_questions
WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state='follow_up_available' AND NEW.status='answered'
BEGIN
  UPDATE coach_ledgers SET used_count=used_count+1,reserved_count=reserved_count-1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id
      AND status='active' AND reserved_count>0 AND used_count<5;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_ledger_inconsistent') END;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;

CREATE TRIGGER coach_p2_release_reservation
AFTER UPDATE OF session_state ON coach_questions
WHEN OLD.session_state='generating' AND OLD.status='processing' AND NEW.session_state IN ('failed','revoked')
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
  UPDATE coach_ledgers SET reserved_count=reserved_count-1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND reserved_count>0;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;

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

CREATE TRIGGER resume_idempotency_requires_committed_effect
BEFORE UPDATE OF status, response_json ON resume_idempotency_v2
WHEN NEW.status='completed' AND (
  (NEW.operation='project-create' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=json_extract(NEW.response_json,'$.id') AND user_id=NEW.user_id)) OR
  (NEW.operation LIKE 'project-patch:%' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,15) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.project.version') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))) OR
  (NEW.operation LIKE 'draft:%' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,7) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.version') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))) OR
  (NEW.operation LIKE 'polish:%' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,8) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.projectVersion') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))) OR
  (NEW.operation LIKE 'suggestion-patch:%' AND (
    NOT EXISTS (SELECT 1 FROM resume_suggestions_v2 WHERE id=substr(NEW.operation,18) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.suggestion.version')) OR
    NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=json_extract(NEW.response_json,'$.projectId') AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.projectVersion') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))
  )) OR
  (NEW.operation LIKE 'evidence-confirm:%' AND (
    NOT EXISTS (SELECT 1 FROM resume_evidence_items WHERE id=substr(NEW.operation,18) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.evidence.version') AND confirmed=1) OR
    NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=json_extract(NEW.response_json,'$.projectId') AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.projectVersion') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))
  )) OR
  (NEW.operation LIKE 'version:%' AND (
    NOT EXISTS (SELECT 1 FROM resume_versions_v2 WHERE id=json_extract(NEW.response_json,'$.id') AND user_id=NEW.user_id) OR
    NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,9) AND user_id=NEW.user_id AND version=json_extract(NEW.response_json,'$.projectVersion') AND draft_write_token=json_extract(NEW.response_json,'$.commitToken'))
  )) OR
  (NEW.operation LIKE 'export:%' AND NOT EXISTS (
    SELECT 1 FROM resume_exports_v2 e JOIN resume_projects_v2 p ON p.id=e.project_id AND p.user_id=e.user_id
    WHERE e.id=json_extract(NEW.response_json,'$.id') AND e.user_id=NEW.user_id AND e.status='ready'
      AND p.status NOT IN ('deletion_requested','deleted') AND p.delete_at>NEW.updated_at
  )) OR
  (NEW.operation LIKE 'project-delete:%' AND NOT EXISTS (SELECT 1 FROM resume_projects_v2 WHERE id=substr(NEW.operation,16) AND user_id=NEW.user_id AND status='deletion_requested' AND draft_write_token=json_extract(NEW.response_json,'$.commitToken')))
)
BEGIN SELECT RAISE(ABORT, 'resume_idempotency_effect_missing'); END;

CREATE TRIGGER coach_p2_reserve_after_insert
AFTER INSERT ON coach_questions
WHEN NEW.session_state='generating'
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
  INSERT OR IGNORE INTO coach_ledgers(assessment_id,user_id,used_count,reserved_count,status,updated_at)
  VALUES(NEW.assessment_id,NEW.user_id,0,0,'active',NEW.updated_at);
  UPDATE coach_ledgers SET status='active',used_count=0,reserved_count=0,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='frozen'
      AND EXISTS (SELECT 1 FROM orders WHERE user_id=NEW.user_id AND assessment_id=NEW.assessment_id AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active');
  UPDATE coach_ledgers SET reserved_count=reserved_count+1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id
      AND status='active' AND used_count+reserved_count<5;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_quota_exhausted') END;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;

CREATE TRIGGER coach_p2_reserve_after_update
AFTER UPDATE OF session_state ON coach_questions
WHEN NEW.session_state='generating' AND NEW.status='processing' AND OLD.session_state IN ('clarifying','failed')
BEGIN
  INSERT OR REPLACE INTO coach_ledger_context(assessment_id,user_id) VALUES(NEW.assessment_id,NEW.user_id);
  INSERT OR IGNORE INTO coach_ledgers(assessment_id,user_id,used_count,reserved_count,status,updated_at)
  VALUES(NEW.assessment_id,NEW.user_id,0,0,'active',NEW.updated_at);
  UPDATE coach_ledgers SET status='active',used_count=0,reserved_count=0,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id AND status='frozen'
      AND EXISTS (SELECT 1 FROM orders WHERE user_id=NEW.user_id AND assessment_id=NEW.assessment_id AND plan IN ('report','resume') AND status='fulfilled' AND entitlement='active');
  UPDATE coach_ledgers SET reserved_count=reserved_count+1,updated_at=NEW.updated_at
    WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id
      AND status='active' AND used_count+reserved_count<5;
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'coach_quota_exhausted') END;
  DELETE FROM coach_ledger_context WHERE assessment_id=NEW.assessment_id AND user_id=NEW.user_id;
END;

CREATE TRIGGER resume_pack_fresh_allowance_on_activation
AFTER UPDATE OF entitlement ON orders
WHEN OLD.entitlement <> 'active'
  AND NEW.entitlement = 'active'
  AND NEW.plan IN ('resume', 'report_to_resume_addon')
BEGIN
  INSERT OR IGNORE INTO resume_allowance_grant_history (order_id, subject_key, granted_at)
  VALUES (
    NEW.id,
    CASE WHEN NEW.user_id IS NOT NULL THEN 'user:' || NEW.user_id ELSE 'session:' || NEW.session_id END,
    NEW.updated_at
  );

  INSERT INTO resume_usage_ledger (
    subject_key, anonymous_scans_used, role_slots_used, tailoring_used, rescans_used,
    exports_used, entitlement_status, updated_at, allowance_order_id, ats_scans_used, ats_scans_limit
  ) SELECT
    CASE WHEN NEW.user_id IS NOT NULL THEN 'user:' || NEW.user_id ELSE 'session:' || NEW.session_id END,
    0, 0, 0, 0, 0, 'active', NEW.updated_at, NEW.id, 0, 4
  WHERE changes() = 1
  ON CONFLICT(subject_key) DO UPDATE SET
    ats_scans_used = 0,
    ats_scans_limit = 4,
    tailoring_used = 0,
    exports_used = 0,
    entitlement_status = 'active',
    updated_at = NEW.updated_at,
    allowance_order_id = NEW.id;
END;

CREATE TRIGGER career_catalog_entry_invalidate_publication AFTER UPDATE OF slug,title,family,summary,content_json,region,status,reviewed_at,published_at,offline_at,replacement_slug,version ON career_catalog_entries
      BEGIN UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.id; END;

CREATE TRIGGER career_catalog_review_delete_invalidate AFTER DELETE ON career_catalog_reviews
          BEGIN UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=OLD.entry_id; END;

CREATE TRIGGER career_catalog_review_insert_invalidate AFTER INSERT ON career_catalog_reviews
          BEGIN UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.entry_id; END;

CREATE TRIGGER career_catalog_review_update_invalidate AFTER UPDATE ON career_catalog_reviews
          BEGIN UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id IN (OLD.entry_id, NEW.entry_id); END;

CREATE TRIGGER career_catalog_source_delete_invalidate AFTER DELETE ON career_catalog_sources
          BEGIN UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=OLD.entry_id; END;

CREATE TRIGGER career_catalog_source_insert_invalidate AFTER INSERT ON career_catalog_sources
          BEGIN UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.entry_id; END;

CREATE TRIGGER career_catalog_source_update_invalidate AFTER UPDATE ON career_catalog_sources
          BEGIN UPDATE career_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id IN (OLD.entry_id, NEW.entry_id); END;

CREATE TRIGGER interview_catalog_entry_invalidate_publication AFTER UPDATE OF slug,title,interview_type,career_tags_json,competency_tags_json,intent,structure,evidence_prompts_json,pitfalls_json,status,reviewed_at,published_at,offline_at,replacement_slug,version ON interview_catalog_entries
      BEGIN UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.id; END;

CREATE TRIGGER interview_catalog_review_delete_invalidate AFTER DELETE ON interview_catalog_reviews
          BEGIN UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=OLD.entry_id; END;

CREATE TRIGGER interview_catalog_review_insert_invalidate AFTER INSERT ON interview_catalog_reviews
          BEGIN UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.entry_id; END;

CREATE TRIGGER interview_catalog_review_update_invalidate AFTER UPDATE ON interview_catalog_reviews
          BEGIN UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id IN (OLD.entry_id, NEW.entry_id); END;

CREATE TRIGGER interview_catalog_source_delete_invalidate AFTER DELETE ON interview_catalog_sources
          BEGIN UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=OLD.entry_id; END;

CREATE TRIGGER interview_catalog_source_insert_invalidate AFTER INSERT ON interview_catalog_sources
          BEGIN UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id=NEW.entry_id; END;

CREATE TRIGGER interview_catalog_source_update_invalidate AFTER UPDATE ON interview_catalog_sources
          BEGIN UPDATE interview_catalog_entries SET publication_valid=0, publication_validated_at=NULL WHERE id IN (OLD.entry_id, NEW.entry_id); END;

CREATE TRIGGER delete_resume_health_after_analysis_tombstone
    AFTER UPDATE OF status ON analyses WHEN NEW.status = 'deleted' AND OLD.status <> 'deleted'
    BEGIN DELETE FROM resume_health_runs WHERE analysis_id = NEW.id; END;
