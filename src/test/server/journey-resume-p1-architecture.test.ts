import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const server = () => readFileSync(`${root}/src/lib/server/journey-resume.ts`, 'utf8');

describe('Resume Builder v2 P1 architecture gates', () => {
  it('uses a dedicated durable idempotency claim and D1 transaction batches', () => {
    const source = server();
    expect(source).toMatch(/INSERT(?: OR IGNORE)? INTO resume_idempotency_v2/);
    expect(source).toContain('await db().batch!([fence, ...statements])');
    expect(source).toContain('completeJobStatement');
    expect(source.indexOf('replayJob(session.userId')).toBeLessThan(source.indexOf("rateLimit(session.userId, 'resume_v2_create'"));
  });

  it('enforces CAS for project, evidence, and suggestion mutations with quoted ETags', () => {
    const source = server();
    expect(source).toContain("UPDATE resume_projects_v2 SET title=?,status=?,selected_template=?,version=version+1");
    expect(source).toContain("UPDATE resume_evidence_items SET confirmed=1,version=version+1");
    expect(source).toContain("UPDATE resume_suggestions_v2 SET decision=?,version=version+1");
    expect(source).toContain('formatResumeEtag');
    expect(readFileSync(`${root}/src/lib/server/journey.ts`, 'utf8')).toContain('headers.ETag = $etag');
  });

  it('requires CSRF on every Resume Builder write family', () => {
    const source = server();
    for (const mutation of [
      'createResumeProject', 'patchResumeProject', 'saveResumeDraft', 'patchResumeEvidence',
      'patchResumeSuggestion', 'polishResumeDraft', 'createResumeVersion', 'deleteResumeProject', 'createResumeExport',
    ]) {
      const start = source.indexOf(`export async function ${mutation}`);
      expect(start, mutation).toBeGreaterThan(-1);
      expect(source.slice(start, start + 900), mutation).toContain('assertResumeCsrf');
    }
  });

  it('ships additive schema support with lease fencing and effect-completion guards', () => {
    const path = `${root}/migrations/0012_resume_builder_v2_p1_blockers.sql`;
    expect(existsSync(path)).toBe(true);
    const sql = readFileSync(path, 'utf8');
    expect(sql).toContain('ALTER TABLE resume_evidence_items ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
    expect(sql).toContain('CREATE TABLE resume_idempotency_v2');
    expect(sql).toContain('CREATE TABLE resume_lease_fences');
    expect(sql).toContain('CREATE TRIGGER resume_require_current_lease');
    expect(sql).toContain('CREATE TRIGGER resume_idempotency_requires_committed_effect');
    expect(sql).toContain("RAISE(ABORT, 'resume_lease_lost')");
    expect(sql).toContain('ALTER TABLE resume_projects_v2 ADD COLUMN draft_write_token TEXT');
    expect(sql).toContain("RAISE(ABORT, 'resume_idempotency_effect_missing')");
    expect(sql).not.toMatch(/DROP\s+TABLE|DELETE\s+FROM/i);
  });

  it('requires aggregate If-Match for version snapshots and fences every atomic domain batch', () => {
    const source = server();
    const version = source.slice(source.indexOf('export async function createResumeVersion'), source.indexOf('export async function deleteResumeProject'));
    expect(version).toContain('const expected = expectedVersion(request)');
    expect(version).toContain('UPDATE resume_projects_v2 SET version=version+1');
    expect(version).toContain('SELECT ?,?,?,?,?,? WHERE EXISTS');
    expect(source).toContain('await db().batch!([fence, ...statements])');
  });

  it('uses one final truth confirmation and persists it atomically with version creation', () => {
    const ui = readFileSync(`${root}/src/components/journey/PrivateResumeBuilder.tsx`, 'utf8');
    expect(ui).toContain('I confirm the information in this resume is accurate and mine to use.');
    expect(ui).toContain('JSON.stringify({ accuracyConfirmed: true })');
    expect(server()).toContain('validateResumeVersionInput(await journeyJson(request))');
    expect(server()).toContain('SET confirmed=1,version=version+1');
  });

  it('uses visible template choices and serializes autosaves so generation waits for the latest save', () => {
    const ui = readFileSync(`${root}/src/components/journey/PrivateResumeBuilder.tsx`, 'utf8');
    expect(ui).toContain('contentChanged ? `/v1/resume-projects/${projectId}/drafts`');
    expect(ui).toContain("method: contentChanged ? 'POST' : 'PATCH'");
    expect(ui).toContain('<fieldset className="journey-card resume-template-picker" disabled={action !== null}><legend>Resume templates</legend>');
    expect(ui).toContain('saveQueueRef.current.then(task, task)');
    expect(ui).toContain('saveQueueRef.current = queued');
    expect(ui).toContain('if (!await saveDraft(true))');
  });

  it('uses a separately fenced polish operation compatible with the completion trigger', () => {
    const source = server();
    const migration = readFileSync(`${root}/migrations/0022_guided_resume_builder.sql`, 'utf8');
    expect(source).toContain('const operation = `polish:${projectId}`');
    expect(source).toContain("evidence_type IN ('summary','experience','project','projects')");
    expect(source).not.toContain('`draft:${projectId}:polish`');
    expect(migration).toContain("NEW.operation LIKE 'polish:%'");
    expect(migration).toContain('id=substr(NEW.operation,8)');
    expect(migration).toContain("version=json_extract(NEW.response_json,'$.projectVersion')");
  });

  it('exposes the evidence mutation through the frozen rewrite surface', () => {
    expect(existsSync(`${root}/src/app/api/v1/resume-evidence/[id]/route.ts`)).toBe(true);
    const config = readFileSync(`${root}/next.config.ts`, 'utf8');
    expect(config).toContain("source: '/v1/resume-evidence/:path*'");
  });
});
