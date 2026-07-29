import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const server = readFileSync(`${process.cwd()}/src/lib/server/journey-workspace.ts`, 'utf8');
const migration = readFileSync(`${process.cwd()}/migrations/0009_career_journey_r3.sql`, 'utf8');
const config = readFileSync(`${process.cwd()}/next.config.ts`, 'utf8');

const batch3Routes = [
  '/v1/journey-targets', '/v1/journey-targets/:id', '/v1/interview-practices', '/v1/interview-practices/:id',
  '/v1/resume-evidence-candidates', '/v1/resume-projects', '/v1/resume-projects/:id',
  '/v1/resume-projects/:id/evidence', '/v1/resume-projects/:id/sections', '/v1/resume-projects/:id/suggestions',
  '/v1/resume-projects/:id/suggestions/:id', '/v1/resume-projects/:id/versions', '/v1/resume-projects/:id/exports',
  '/v1/resume-exports/:id/download',
];

describe('R3 Batch 3 private practice and resume contracts', () => {
  it('exposes every private API through the external /v1 contract', () => {
    for (const route of batch3Routes) expect(config).toContain(`source: '${route}'`);
  });

  it('scopes every private root and child read to the OAuth owner', () => {
    expect(server).toContain('WHERE ${idColumn}=? AND user_id=?');
    expect(server).toContain('WHERE practice_id=? AND user_id=?');
    expect(server).toContain('WHERE project_id=? AND user_id=?');
    expect(server).not.toMatch(/console\.(?:log|error|warn)/);
  });

  it('requires confirmed evidence lineage before accepted suggestions', () => {
    expect(server).toContain("decision === 'accepted'");
    expect(server).toContain('confirmed=1 AND id IN');
    expect(server).toContain("fail('EVIDENCE_REQUIRED', 422)");
  });

  it('uses isolated idempotency and usage ledgers without legacy ATS ledgers', () => {
    expect(server).toContain('journey_idempotency_keys');
    expect(server).toContain('journey_usage_ledger');
    expect(server).not.toMatch(/INSERT INTO (?:resume_usage_ledger|resume_export_ledger|resume_rescan_ledger)/);
    expect(server).toContain("DELETE FROM journey_idempotency_keys");
  });

  it('keeps private exports owner-bound, expiring and revocable', () => {
    expect(migration).toContain('CREATE TABLE resume_exports_v2');
    expect(server).toContain('download_handle=? AND user_id=?');
    expect(server).toContain("status='revoked'");
    expect(server).toContain("'Cache-Control': 'private, no-store'");
  });

  it('deletes a target without cascading saved work', () => {
    expect(migration).toContain('target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL');
    expect(server).toContain('jd_text=NULL');
    expect(server).not.toMatch(/DELETE FROM (?:resume_projects_v2|private_interview_practices) WHERE target_id/);
  });
});
