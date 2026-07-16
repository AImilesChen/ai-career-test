import { describe, expect, it } from 'vitest';
import { runRetentionCleanup } from '@/lib/server/retention';

class Statement {
  constructor(private db: FakeDb, private sql: string) {}
  private values: unknown[] = [];
  bind(...values: unknown[]) { this.values = values; return this; }
  async all() {
    if (this.sql.includes('SELECT r2_key')) return { results: [{ r2_key: 'reports/old.pdf' }] };
    return { results: [] };
  }
  async run() {
    this.db.executed.push({ sql: this.sql, values: this.values });
    return { meta: { changes: 1 } };
  }
}
class FakeDb {
  executed: Array<{ sql: string; values: unknown[] }> = [];
  prepare(sql: string) { return new Statement(this, sql); }
}

describe('retention cleanup', () => {
  it('deletes expired report objects and purges 30-day assessments plus expired auth state', async () => {
    const db = new FakeDb();
    const deleted: string[] = [];
    const bucket = { delete: async (key: string) => { deleted.push(key); } };
    const result = await runRetentionCleanup(db, bucket, new Date('2026-07-15T00:00:00.000Z'));

    expect(deleted).toEqual(['reports/old.pdf']);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM assessments'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('UPDATE sessions') && entry.sql.includes('orders.session_id'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM sessions') && entry.sql.includes('NOT EXISTS'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM oauth_states'))).toBe(true);
    expect(db.executed.some((entry) => entry.sql.startsWith('DELETE FROM idempotency_keys'))).toBe(true);
    expect(result.reportObjectsDeleted).toBe(1);
    expect(result.assessmentCutoff).toBe('2026-06-15T00:00:00.000Z');
  });
});
