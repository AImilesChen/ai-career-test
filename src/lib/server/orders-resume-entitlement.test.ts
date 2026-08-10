import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const dirs: string[] = [];
function database(seed = ''): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'resume-entitlement-'));
  dirs.push(dir);
  const file = path.join(dir, 'test.sqlite');
  const migration = readFileSync(path.join(process.cwd(), 'migrations/0025_resume_pack_fresh_allowance.sql'), 'utf8');
  execFileSync('sqlite3', [file, `
    PRAGMA foreign_keys=ON;
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, plan TEXT NOT NULL, session_id TEXT, user_id TEXT,
      status TEXT NOT NULL, entitlement TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE resume_usage_ledger (
      subject_key TEXT PRIMARY KEY, anonymous_scans_used INTEGER NOT NULL DEFAULT 0,
      role_slots_used INTEGER NOT NULL DEFAULT 0, tailoring_used INTEGER NOT NULL DEFAULT 0,
      rescans_used INTEGER NOT NULL DEFAULT 0, exports_used INTEGER NOT NULL DEFAULT 0,
      entitlement_status TEXT NOT NULL DEFAULT 'none', updated_at TEXT NOT NULL
    );
    ${migration}
    ${seed}
  `]);
  return file;
}
function rows(file: string, sql: string): string[][] {
  const output = execFileSync('sqlite3', ['-separator', '|', file, sql], { encoding: 'utf8' }).trim();
  return output ? output.split('\n').map((line) => line.split('|')) : [];
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

describe('fresh Resume Pack allowance activation', () => {
  it('atomically starts the first newly active pack with fresh finite allowances', () => {
    const file = database(`
      INSERT INTO orders VALUES ('old','resume',NULL,'user-1','refunded','revoked','2026-08-01');
      INSERT INTO orders VALUES ('new','report_to_resume_addon',NULL,'user-1','checkout_pending','pending','2026-08-02');
      INSERT INTO resume_usage_ledger VALUES ('user:user-1',0,1,2,3,4,'revoked','2026-08-01',NULL);
      UPDATE orders SET status='paid', entitlement='active', updated_at='2026-08-02T01:00:00Z'
        WHERE id='new' AND status='checkout_pending' AND entitlement='pending';
    `);
    expect(rows(file, "SELECT role_slots_used,tailoring_used,rescans_used,exports_used,entitlement_status,allowance_order_id FROM resume_usage_ledger WHERE subject_key='user:user-1'"))
      .toEqual([['0','0','0','0','active','new']]);
  });

  it('does not grant again for duplicate activation or while another pack remains active', () => {
    const file = database(`
      INSERT INTO orders VALUES ('first','resume',NULL,'user-1','checkout_pending','pending','2026-08-01');
      INSERT INTO orders VALUES ('second','report_to_resume_addon',NULL,'user-1','checkout_pending','pending','2026-08-02');
      UPDATE orders SET status='paid', entitlement='active', updated_at='2026-08-01T01:00:00Z' WHERE id='first';
      UPDATE resume_usage_ledger SET role_slots_used=1,tailoring_used=1,rescans_used=1,exports_used=1;
      UPDATE orders SET status='paid', entitlement='active', updated_at='2026-08-01T01:00:01Z' WHERE id='first';
      UPDATE orders SET status='paid', entitlement='active', updated_at='2026-08-02T01:00:00Z' WHERE id='second';
    `);
    expect(rows(file, "SELECT role_slots_used,tailoring_used,rescans_used,exports_used,allowance_order_id FROM resume_usage_ledger WHERE subject_key='user:user-1'"))
      .toEqual([['1','1','1','1','first']]);
  });

  it('keeps a refunded terminal state safe from a stale completion CAS', () => {
    const file = database(`
      INSERT INTO orders VALUES ('new','resume',NULL,'user-1','refunded','revoked','2026-08-02');
      INSERT INTO resume_usage_ledger VALUES ('user:user-1',0,1,0,0,0,'revoked','2026-08-02',NULL);
      UPDATE orders SET status='paid', entitlement='active', updated_at='2026-08-02T01:00:00Z'
        WHERE id='new' AND status='checkout_pending' AND entitlement='pending';
    `);
    expect(rows(file, "SELECT status,entitlement FROM orders WHERE id='new'; SELECT role_slots_used,entitlement_status FROM resume_usage_ledger"))
      .toEqual([['refunded','revoked'],['1','revoked']]);
    const service = readFileSync(path.join(process.cwd(), 'src/lib/server/orders.ts'), 'utf8');
    expect(service).toContain('WHERE id = ? AND status = ? AND entitlement = ?');
  });
});
