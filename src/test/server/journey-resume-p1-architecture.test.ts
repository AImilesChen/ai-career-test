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
    expect(source).toContain("UPDATE resume_projects_v2 SET title=?,status=?,version=version+1");
    expect(source).toContain("UPDATE resume_evidence_items SET confirmed=1,version=version+1");
    expect(source).toContain("UPDATE resume_suggestions_v2 SET decision=?,version=version+1");
    expect(source).toContain('formatResumeEtag');
    expect(readFileSync(`${root}/src/lib/server/journey.ts`, 'utf8')).toContain('headers.ETag = $etag');
  });

  it('requires CSRF on every Resume Builder write family', () => {
    const source = server();
    for (const mutation of [
      'createResumeProject', 'patchResumeProject', 'saveResumeDraft', 'patchResumeEvidence',
      'patchResumeSuggestion', 'createResumeVersion', 'deleteResumeProject', 'createResumeExport',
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

  it('makes fact confirmation a separate persisted mutation rather than a draft checkbox', () => {
    const ui = readFileSync(`${root}/src/components/journey/PrivateResumeBuilder.tsx`, 'utf8');
    expect(ui).toContain('/v1/resume-evidence/');
    expect(ui).toContain('Confirm this saved fact');
    expect(ui.slice(ui.indexOf('export function ResumeEditor'))).not.toContain('type="checkbox"');
    expect(server()).toContain("strictObject(await journeyJson(request), ['confirmed'], ['confirmed'])");
  });

  it('locks the template selector while a save is in flight to prevent selection races', () => {
    const ui = readFileSync(`${root}/src/components/journey/PrivateResumeBuilder.tsx`, 'utf8');
    expect(ui).toContain('<select aria-label="PDF layout" disabled={saving} value={selectedTemplate}');
  });

  it('exposes the evidence mutation through the frozen rewrite surface', () => {
    expect(existsSync(`${root}/src/app/api/v1/resume-evidence/[id]/route.ts`)).toBe(true);
    const config = readFileSync(`${root}/next.config.ts`, 'utf8');
    expect(config).toContain("source: '/v1/resume-evidence/:path*'");
  });
});
