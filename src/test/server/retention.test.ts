import { describe, expect, it } from 'vitest';
import { runRetentionCleanup } from '@/lib/server/retention';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

class Statement {
  constructor(private db: FakeDb, private sql: string) {}
  private values: unknown[] = [];
  bind(...values: unknown[]) { this.values = values; return this; }
  async all() {
    if (this.sql.includes("name='growth_action_plans'")) return { results: this.db.hasGrowth ? [{ name: 'growth_action_plans' }] : [] };
    if (this.sql.includes("name='queue_detached_report'")) return { results: [{ name: 'queue_detached_report' }] };
    if (this.sql.includes('FROM report_object_deletions')) return { results: [{ r2_key: 'reports/old.pdf' }] };
    if (this.sql.includes('FROM exports')) return { results: [{ id: 'export_1', r2_key: 'resume/exports/old.pdf' }] };
    if (this.sql.includes('FROM resume_documents')) return { results: [{ r2_key: 'resume/quarantine/old.pdf' }] };
    if (this.sql.includes('FROM resume_object_deletions')) return { results: [{ r2_key: 'resume/quarantine/queued.pdf' }] };
    return { results: [] };
  }
  async run() {
    this.db.executed.push({ sql: this.sql, values: this.values });
    return { meta: { changes: 1 } };
  }
}
class FakeDb {
  executed: Array<{ sql: string; values: unknown[] }> = [];
  constructor(public hasGrowth = false) {}
  prepare(sql: string) { return new Statement(this, sql); }
}

const sqlValue = (value: unknown) => value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
class SqliteStatement {
  private values: unknown[] = [];
  constructor(private file: string, private sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  private bound() { let index = 0; return this.sql.replace(/\?/g, () => sqlValue(this.values[index++])); }
  async all() {
    const output = execFileSync('sqlite3', ['-json', this.file, this.bound()], { encoding: 'utf8' }).trim();
    return { results: output ? JSON.parse(output) : [] };
  }
  async run() {
    const output = execFileSync('sqlite3', ['-json', this.file, `${this.bound()}; SELECT changes() AS changes;`], { encoding: 'utf8' }).trim();
    const rows = output ? JSON.parse(output) : [];
    return { meta: { changes: Number(rows.at(-1)?.changes || 0) } };
  }
}
class SqliteDb {
  constructor(private file: string) {}
  prepare(sql: string) { return new SqliteStatement(this.file, sql); }
}

describe('retention cleanup', () => {
  it('uses the private resume bucket for expired and queued resume objects before purging relational data', async () => {
    const db = new FakeDb();
    const reportDeleted: string[] = [];
    const resumeDeleted: string[] = [];
    const reportBucket = { delete: async (key: string) => { reportDeleted.push(key); } };
    const resumeBucket = { delete: async (key: string) => { resumeDeleted.push(key); } };
    const result = await runRetentionCleanup(db, reportBucket, resumeBucket, new Date('2026-07-15T00:00:00.000Z'));

    expect(reportDeleted).toEqual(['reports/old.pdf']);
    expect(resumeDeleted).toEqual([
      'resume/quarantine/queued.pdf',
      'resume/exports/old.pdf',
      'resume/quarantine/old.pdf',
    ]);
    expect(db.executed.some((entry) => entry.sql.includes("UPDATE resume_object_deletions SET status = 'completed'"))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM exports'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM resume_documents'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM assessments'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM sessions'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM oauth_states'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM idempotency_keys'))).toBe(true);
    expect(result.reportObjectsDeleted).toBe(1);
    expect(result.assessmentCutoff).toBe('2026-06-15T00:00:00.000Z');
  });

  it('archives expired growth plans and purges their graph only at delete_at', async () => {
    const db = new FakeDb(true);
    const bucket = { delete: async () => undefined };
    await runRetentionCleanup(db, bucket, bucket, new Date('2026-07-15T00:00:00.000Z'));
    expect(db.executed.some((entry) => entry.sql.startsWith("UPDATE growth_action_plans SET status='archived_readonly'"))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM growth_action_plans WHERE delete_at<='))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM growth_entitlement_activations WHERE delete_at<='))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith("UPDATE growth_share_events SET revoked_at="))).toBe(true);
  });

  it.each([
    ['document', 'doc_held'],
    ['analysis', 'scan_held'],
  ])('preserves expired relational rows and R2 objects under a %s legal hold', async (resourceType, resourceId) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'resume-retention-'));
    const file = path.join(dir, 'test.sqlite');
    try {
      execFileSync('sqlite3', [file, `
        PRAGMA foreign_keys=ON;
        CREATE TABLE assessments(id TEXT PRIMARY KEY, created_at TEXT, answers TEXT, session_id TEXT,totals TEXT,strongest TEXT,matches TEXT,result_json TEXT);
        CREATE TABLE report_jobs(id TEXT, r2_key TEXT, assessment_id TEXT, status TEXT, created_at TEXT, updated_at TEXT, delivered_at TEXT, message TEXT);
        CREATE TABLE growth_action_plans(source_assessment_id TEXT,status TEXT,updated_at TEXT,expiry_at TEXT,delete_at TEXT);
        CREATE TABLE growth_entitlement_activations(source_assessment_id TEXT,delete_at TEXT);
        CREATE TABLE growth_share_events(revoked_at TEXT,purge_status TEXT,expires_at TEXT);
        CREATE TABLE growth_idempotency_keys(updated_at TEXT);
        CREATE TABLE growth_rate_limits(updated_at TEXT);
        CREATE TABLE orders(assessment_id TEXT,entitlement TEXT,status TEXT);
        CREATE TABLE assessment_drafts(updated_at TEXT);
        CREATE TABLE resume_documents(id TEXT PRIMARY KEY, r2_key TEXT, delete_at TEXT);
        CREATE TABLE analyses(id TEXT PRIMARY KEY, document_id TEXT REFERENCES resume_documents(id) ON DELETE CASCADE);
        CREATE TABLE exports(id TEXT PRIMARY KEY, analysis_id TEXT REFERENCES analyses(id) ON DELETE CASCADE, r2_key TEXT, expires_at TEXT);
        CREATE TABLE resume_audit_logs(resource_type TEXT, resource_id TEXT, action TEXT);
        CREATE TABLE resume_object_deletions(r2_key TEXT, resource_type TEXT, resource_id TEXT, status TEXT, attempts INTEGER, created_at TEXT, completed_at TEXT);
        CREATE TABLE resume_idempotency_keys(created_at TEXT);
        CREATE TABLE sessions(id TEXT,expires_at INTEGER,email TEXT,csrf_token TEXT,name TEXT,picture TEXT);
        ${readFileSync('migrations/0033_order_retention.sql','utf8')}
        CREATE TABLE oauth_states(expires_at INTEGER);
        CREATE TABLE idempotency_keys(created_at INTEGER);
        CREATE TABLE stripe_webhook_events(updated_at TEXT, status TEXT);
        INSERT INTO resume_documents VALUES ('doc_held','resume/held.pdf','2020-01-01T00:00:00.000Z');
        INSERT INTO analyses VALUES ('scan_held','doc_held');
        INSERT INTO exports VALUES ('exp_held','scan_held','resume/held-export.pdf','2020-01-01T00:00:00.000Z');
        INSERT INTO resume_audit_logs VALUES ('${resourceType}','${resourceId}','legal_hold');
      `]);
      const deleted: string[] = [];
      const bucket = { delete: async (key: string) => { deleted.push(key); } };
      await runRetentionCleanup(new SqliteDb(file), bucket, bucket, new Date('2026-07-15T00:00:00.000Z'));
      expect(deleted).not.toContain('resume/held.pdf');
      expect(deleted).not.toContain('resume/held-export.pdf');
      expect(execFileSync('sqlite3', [file, 'SELECT COUNT(*) FROM resume_documents;'], { encoding: 'utf8' }).trim()).toBe('1');
      expect(execFileSync('sqlite3', [file, 'SELECT COUNT(*) FROM exports;'], { encoding: 'utf8' }).trim()).toBe('1');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
