-- Career Journey R3 additive schema. All module flags remain runtime configuration and default off.
PRAGMA foreign_keys = ON;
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
CREATE INDEX idx_journey_targets_owner ON journey_targets(user_id, updated_at);
CREATE INDEX idx_journey_targets_retention ON journey_targets(delete_at);
CREATE TABLE career_catalog_entries (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, family TEXT NOT NULL,
  summary TEXT NOT NULL, content_json TEXT NOT NULL, region TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','published','offline')),
  reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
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
CREATE INDEX idx_career_catalog_publish ON career_catalog_entries(status, reviewed_at, published_at);
CREATE INDEX idx_career_catalog_source ON career_catalog_sources(entry_id);
CREATE INDEX idx_career_catalog_review ON career_catalog_reviews(entry_id, reviewed_at);
CREATE TABLE interview_catalog_entries (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, interview_type TEXT NOT NULL,
  career_tags_json TEXT NOT NULL, competency_tags_json TEXT NOT NULL, intent TEXT NOT NULL, structure TEXT NOT NULL,
  evidence_prompts_json TEXT NOT NULL, pitfalls_json TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','published','offline')),
  reviewed_at TEXT, published_at TEXT, offline_at TEXT, replacement_slug TEXT, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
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
CREATE INDEX idx_interview_catalog_publish ON interview_catalog_entries(status, reviewed_at, published_at);
CREATE INDEX idx_interview_catalog_source ON interview_catalog_sources(entry_id);
CREATE INDEX idx_interview_catalog_review ON interview_catalog_reviews(entry_id, reviewed_at);
CREATE TABLE private_interview_practices (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_item_id TEXT REFERENCES interview_catalog_entries(id) ON DELETE SET NULL, catalog_item_version INTEGER,
  target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','active','completed','deletion_requested','deleted')),
  version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
);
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
CREATE INDEX idx_practice_owner ON private_interview_practices(user_id, updated_at);
CREATE INDEX idx_practice_retention ON private_interview_practices(delete_at);
CREATE TABLE resume_projects_v2 (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK(length(title)<=160), status TEXT NOT NULL CHECK(status IN ('draft','active','archived','deletion_requested','deleted')),
  version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
);
CREATE TABLE resume_evidence_items (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  evidence_type TEXT NOT NULL, fact_text TEXT NOT NULL CHECK(length(fact_text)<=4000), source_type TEXT NOT NULL,
  user_asserted INTEGER NOT NULL DEFAULT 0 CHECK(user_asserted IN (0,1)), confirmed INTEGER NOT NULL DEFAULT 0 CHECK(confirmed IN (0,1)), created_at TEXT NOT NULL
);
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
  idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(user_id, idempotency_key)
);
CREATE TABLE journey_usage_ledger (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, module_code TEXT NOT NULL, action_code TEXT NOT NULL,
  resource_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, units INTEGER NOT NULL CHECK(units>=0), status TEXT NOT NULL,
  created_at TEXT NOT NULL, UNIQUE(user_id, module_code, action_code, idempotency_key)
);
CREATE INDEX idx_resume_project_owner ON resume_projects_v2(user_id, updated_at);
CREATE INDEX idx_resume_retention ON resume_projects_v2(delete_at);
CREATE INDEX idx_journey_ledger_owner ON journey_usage_ledger(user_id, created_at);
CREATE TABLE journey_idempotency_keys (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, scope TEXT NOT NULL, idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL, status INTEGER NOT NULL DEFAULT 202, response_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, scope, idempotency_key)
);
CREATE INDEX idx_journey_idempotency_cleanup ON journey_idempotency_keys(updated_at);
CREATE TABLE resume_exports_v2 (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES resume_projects_v2(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES resume_versions_v2(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE, download_handle TEXT NOT NULL UNIQUE, status TEXT NOT NULL CHECK(status IN ('ready','expired','revoked')),
  download_expires_at TEXT NOT NULL, delete_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX idx_resume_exports_v2_owner ON resume_exports_v2(user_id, created_at);
CREATE INDEX idx_resume_exports_v2_cleanup ON resume_exports_v2(delete_at);
CREATE TABLE cover_letter_projects (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, resume_version_id TEXT NOT NULL REFERENCES resume_versions_v2(id), target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK(length(title)<=160), selected_evidence_ids_json TEXT NOT NULL, tone TEXT NOT NULL CHECK(tone IN ('professional','concise','warm')), length_code TEXT NOT NULL CHECK(length_code IN ('short','standard')),
  status TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
);
CREATE TABLE cover_letter_sections (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, section_text TEXT NOT NULL, evidence_ids_json TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('pending','accepted','rejected')), version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE cover_letter_suggestions (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  section_id TEXT REFERENCES cover_letter_sections(id) ON DELETE CASCADE, suggestion_text TEXT NOT NULL, evidence_ids_json TEXT NOT NULL, decision TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE cover_letter_versions (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_json TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, UNIQUE(project_id, version)
);
CREATE TABLE cover_letter_generation_jobs (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(user_id,idempotency_key)
);
CREATE TABLE cover_letter_exports (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES cover_letter_projects(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES cover_letter_versions(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE, download_handle TEXT NOT NULL UNIQUE, status TEXT NOT NULL CHECK(status IN ('ready','expired','revoked')),
  download_expires_at TEXT NOT NULL, delete_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX idx_cover_owner ON cover_letter_projects(user_id, updated_at);
CREATE INDEX idx_cover_retention ON cover_letter_projects(delete_at);
CREATE INDEX idx_cover_exports_owner ON cover_letter_exports(user_id, created_at);
CREATE INDEX idx_cover_exports_cleanup ON cover_letter_exports(delete_at);
CREATE TABLE mock_interview_sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  career_entry_id TEXT NOT NULL REFERENCES career_catalog_entries(id), interview_type TEXT NOT NULL CHECK(length(interview_type)<=60), difficulty TEXT NOT NULL CHECK(difficulty IN ('introductory','standard','advanced')), status TEXT NOT NULL CHECK(status IN ('draft','active','paused','completed','deletion_requested','deleted')),
  current_question INTEGER NOT NULL DEFAULT 0, question_count INTEGER NOT NULL CHECK(question_count BETWEEN 5 AND 8), version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
);
CREATE TABLE mock_interview_questions (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES mock_interview_sessions(id) ON DELETE CASCADE, catalog_item_id TEXT NOT NULL REFERENCES interview_catalog_entries(id), catalog_item_version INTEGER NOT NULL,
  position INTEGER NOT NULL, prompt_text TEXT NOT NULL CHECK(length(prompt_text)<=2000), created_at TEXT NOT NULL, UNIQUE(session_id,position)
);
CREATE TABLE mock_interview_answers (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES mock_interview_sessions(id) ON DELETE CASCADE, question_id TEXT NOT NULL REFERENCES mock_interview_questions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, answer_text TEXT NOT NULL CHECK(length(answer_text)<=6000), version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE mock_interview_feedback (
  id TEXT PRIMARY KEY, answer_id TEXT NOT NULL REFERENCES mock_interview_answers(id) ON DELETE CASCADE, structure_code TEXT NOT NULL, relevance_code TEXT NOT NULL,
  specificity_code TEXT NOT NULL, evidence_quality_code TEXT NOT NULL, evidence_quote TEXT, created_at TEXT NOT NULL
);
CREATE TABLE mock_interview_events (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES mock_interview_sessions(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_code TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE mock_interview_jobs (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES mock_interview_sessions(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(user_id,idempotency_key)
);
CREATE INDEX idx_mock_owner ON mock_interview_sessions(user_id, updated_at);
CREATE INDEX idx_mock_retention ON mock_interview_sessions(delete_at);
CREATE TABLE negotiation_cases (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL,
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  pay_period TEXT NOT NULL CHECK(pay_period IN ('annual','monthly','weekly','hourly','one_time')),
  role_title TEXT NOT NULL CHECK(length(role_title) BETWEEN 1 AND 160), level TEXT CHECK(level IS NULL OR length(level)<=120),
  location TEXT CHECK(location IS NULL OR length(location)<=160), status TEXT NOT NULL CHECK(status IN ('active','archived','deletion_requested','deleted')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, delete_at TEXT NOT NULL
);
CREATE TABLE negotiation_offer_components (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  component_type TEXT NOT NULL CHECK(length(component_type) BETWEEN 1 AND 60),
  amount_minor INTEGER CHECK(amount_minor IS NULL OR (typeof(amount_minor)='integer' AND amount_minor>=0)),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)), note TEXT CHECK(note IS NULL OR length(note)<=1000), created_at TEXT NOT NULL
);
CREATE TABLE negotiation_priorities (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 120), rank INTEGER NOT NULL CHECK(rank>0),
  ideal_minor INTEGER CHECK(ideal_minor IS NULL OR (typeof(ideal_minor)='integer' AND ideal_minor>=0)),
  minimum_minor INTEGER CHECK(minimum_minor IS NULL OR (typeof(minimum_minor)='integer' AND minimum_minor>=0)),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)), created_at TEXT NOT NULL,
  CHECK(ideal_minor IS NULL OR minimum_minor IS NULL OR minimum_minor<=ideal_minor), UNIQUE(case_id,rank)
);
CREATE TABLE negotiation_scenarios (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_type TEXT NOT NULL CHECK(scenario_type IN ('accept','counter','non_cash')),
  amount_minor INTEGER CHECK(amount_minor IS NULL OR (typeof(amount_minor)='integer' AND amount_minor>=0)),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency=upper(currency)),
  pay_period TEXT NOT NULL CHECK(pay_period IN ('annual','monthly','weekly','hourly','one_time')),
  concessions TEXT CHECK(concessions IS NULL OR length(concessions)<=2000), non_cash_terms TEXT CHECK(non_cash_terms IS NULL OR length(non_cash_terms)<=2000), created_at TEXT NOT NULL
);
CREATE TABLE negotiation_scripts (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK(channel IN ('email','phone')), script_text TEXT NOT NULL CHECK(length(script_text) BETWEEN 1 AND 8000),
  user_editable INTEGER NOT NULL DEFAULT 1 CHECK(user_editable=1), version INTEGER NOT NULL CHECK(version>0), created_at TEXT NOT NULL,
  UNIQUE(case_id,channel,version)
);
CREATE TABLE negotiation_generation_jobs (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES negotiation_cases(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(user_id,idempotency_key)
);
CREATE INDEX idx_negotiation_owner ON negotiation_cases(user_id, updated_at);
CREATE INDEX idx_negotiation_retention ON negotiation_cases(delete_at);
CREATE INDEX idx_negotiation_scenarios ON negotiation_scenarios(case_id, scenario_type);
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
CREATE INDEX idx_journey_links_owner ON journey_task_links(user_id, created_at);
CREATE INDEX idx_journey_links_source ON journey_task_links(source_type, source_id);
CREATE INDEX idx_journey_links_action ON journey_task_links(growth_action_id);
PRAGMA foreign_key_check;
