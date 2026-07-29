import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(`${process.cwd()}/migrations/0009_career_journey_r3.sql`, 'utf8');
const tables = [
  'journey_targets', 'career_catalog_entries', 'career_catalog_sources', 'career_catalog_reviews', 'career_catalog_relations',
  'interview_catalog_entries', 'interview_catalog_sources', 'interview_catalog_reviews', 'interview_catalog_relations',
  'private_interview_practices', 'private_interview_practice_versions', 'private_interview_practice_events',
  'resume_projects_v2', 'resume_evidence_items', 'resume_sections_v2', 'resume_suggestions_v2', 'resume_versions_v2', 'resume_generation_jobs_v2', 'journey_usage_ledger',
  'cover_letter_projects', 'cover_letter_sections', 'cover_letter_suggestions', 'cover_letter_versions', 'cover_letter_generation_jobs',
  'mock_interview_sessions', 'mock_interview_questions', 'mock_interview_answers', 'mock_interview_feedback', 'mock_interview_events', 'mock_interview_jobs',
  'negotiation_cases', 'negotiation_offer_components', 'negotiation_priorities', 'negotiation_scenarios', 'negotiation_scripts', 'negotiation_generation_jobs',
  'journey_task_links', 'journey_task_link_events',
];

describe('0009 Career Journey R3 additive migration', () => {
  it('creates every PRD-named table without mutating legacy tables', () => {
    for (const table of tables) expect(sql).toContain(`CREATE TABLE ${table}`);
    expect(sql).not.toMatch(/\b(?:DROP|RENAME)\s+(?:TABLE|COLUMN)\b/i);
  });
  it('includes owner, retention, idempotency, CAS and lookup indexes', () => {
    expect(sql).toContain('user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE');
    expect(sql).toContain('delete_at TEXT NOT NULL');
    expect(sql).toContain('request_hash TEXT NOT NULL');
    expect(sql).toContain('version INTEGER NOT NULL DEFAULT 1');
    expect((sql.match(/CREATE (?:UNIQUE )?INDEX/g) || []).length).toBeGreaterThanOrEqual(16);
    expect(sql).toContain('PRAGMA foreign_key_check');
  });
});
