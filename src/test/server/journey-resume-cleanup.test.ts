import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { cleanupResumeBuilderData } from '../../../worker-jobs';

describe('Resume Builder v2 scheduled retention cleanup', () => {
  it('revokes expired handles, removes 7-day exports from R2 before metadata, and purges expired private projects', async () => {
    const executed: Array<{ sql: string; values: unknown[] }> = [];
    const deleted: string[] = [];
    const DB = {
      prepare(sql: string) {
        const statement = {
          values: [] as unknown[],
          bind(...values: unknown[]) { this.values = values; return this; },
          async all() {
            return sql.includes('SELECT id,r2_key FROM resume_exports_v2')
              ? { results: [{ id: 'export_expired', r2_key: 'journey-r2/resume-builder-v2/user/export.pdf' }] }
              : { results: [] };
          },
          async run() { executed.push({ sql, values: this.values }); return { meta: { changes: 1 } }; },
        };
        return statement;
      },
      batch: vi.fn(async (statements: Array<{ run(): Promise<unknown> }>) => Promise.all(statements.map((statement) => statement.run()))),
    };
    const RESUME_BUCKET = { delete: vi.fn(async (key: string) => { deleted.push(key); }) };

    const result = await cleanupResumeBuilderData({ DB, RESUME_BUCKET }, new Date('2026-07-30T12:00:00.000Z'));

    expect(deleted).toEqual(['journey-r2/resume-builder-v2/user/export.pdf']);
    expect(executed.some((item) => item.sql.includes("status='expired'") && item.sql.includes('download_expires_at<=?'))).toBe(true);
    expect(executed.some((item) => item.sql.includes('download_token_hash=NULL'))).toBe(true);
    expect(executed.some((item) => item.sql.includes('DELETE FROM resume_exports_v2') && item.values[0] === 'export_expired')).toBe(true);
    expect(executed.some((item) => item.sql.includes('DELETE FROM resume_projects_v2 WHERE delete_at<=?'))).toBe(true);
    expect(executed.some((item) => item.sql.includes('DELETE FROM resume_generation_jobs_v2') && item.sql.includes('updated_at<=?'))).toBe(true);
    expect(executed.some((item) => item.sql.includes('DELETE FROM resume_idempotency_v2') && item.values[0] === '2026-07-30T11:45:00.000Z')).toBe(true);
    expect(executed.some((item) => item.sql.includes('DELETE FROM resume_lease_fences'))).toBe(true);
    expect(result.deletedObjects).toBe(1);
  });

  it('registers Resume Builder retention in the scheduled worker', () => {
    const worker = readFileSync('worker-entry.mjs', 'utf8');
    expect(worker).toContain('cleanupResumeBuilderData');
    expect(worker).toContain('cleanupResumeBuilderData(env)');
  });

  it('keeps export metadata for retry when R2 deletion fails', async () => {
    const executed: string[] = [];
    const DB = {
      prepare(sql: string) {
        return {
          bind() { return this; },
          async all() { return sql.includes('SELECT id,r2_key FROM resume_exports_v2') ? { results: [{ id: 'export_retry', r2_key: 'retry.pdf' }] } : { results: [] }; },
          async run() { executed.push(sql); return { meta: { changes: 1 } }; },
        };
      },
      batch: vi.fn(async () => []),
    };
    const RESUME_BUCKET = { delete: vi.fn(async () => { throw new Error('temporary R2 failure'); }) };

    const result = await cleanupResumeBuilderData({ DB, RESUME_BUCKET }, new Date('2026-07-30T12:00:00.000Z'));

    expect(executed.some((sql) => sql.includes('DELETE FROM resume_exports_v2'))).toBe(false);
    expect(result.failedObjects).toBe(1);
  });
});
