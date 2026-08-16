import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const dirs: string[] = [];
function migrate(seed: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'resume-unified-scans-'));
  dirs.push(dir);
  const file = path.join(dir, 'test.sqlite');
  const migration = readFileSync(path.join(process.cwd(), 'migrations/0027_resume_pack_unified_scans.sql'), 'utf8');
  const topupMigration = readFileSync(path.join(process.cwd(), 'migrations/0029_resume_scan_limit_topups.sql'), 'utf8');
  execFileSync('sqlite3', [file, `
    CREATE TABLE orders (id TEXT PRIMARY KEY, plan TEXT, session_id TEXT, user_id TEXT, status TEXT, entitlement TEXT, updated_at TEXT);
    CREATE TABLE resume_usage_ledger (
      subject_key TEXT PRIMARY KEY, anonymous_scans_used INTEGER NOT NULL DEFAULT 0,
      role_slots_used INTEGER NOT NULL DEFAULT 0, tailoring_used INTEGER NOT NULL DEFAULT 0,
      rescans_used INTEGER NOT NULL DEFAULT 0, exports_used INTEGER NOT NULL DEFAULT 0,
      entitlement_status TEXT NOT NULL DEFAULT 'none', updated_at TEXT NOT NULL,
      allowance_order_id TEXT
    );
    CREATE TRIGGER resume_pack_fresh_allowance_on_activation AFTER UPDATE OF entitlement ON orders BEGIN SELECT 1; END;
    ${seed}
    ${migration}
    ${topupMigration}
  `]);
  return file;
}
function value(file: string, sql: string): string {
  return execFileSync('sqlite3', [file, sql], { encoding: 'utf8' }).trim();
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

describe('Resume Pack unified ATS scan migration', () => {
  it.each([
    [0, 0, 0], [1, 0, 1], [1, 2, 3], [1, 3, 4], [9, 9, 4],
  ])('preserves historical usage as role scans plus rescans: %i + %i = %i used', (roles, rescans, expected) => {
    const file = migrate(`INSERT INTO resume_usage_ledger VALUES ('user:u',0,${roles},0,${rescans},0,'active','2026-08-13',NULL);`);
    expect(value(file, "SELECT ats_scans_used FROM resume_usage_ledger WHERE subject_key='user:u'"))
      .toBe(String(expected));
  });

  it('preserves legacy audit counters while a fresh purchase grants all current Pack allowances', () => {
    const file = migrate(`
      INSERT INTO orders VALUES ('fresh','resume',NULL,'u','pending','pending','2026-08-13');
      INSERT INTO resume_usage_ledger VALUES ('user:u',0,1,2,3,4,'revoked','2026-08-12',NULL);
    `);
    execFileSync('sqlite3', [file, "UPDATE orders SET status='paid', entitlement='active', updated_at='2026-08-13T01:00:00Z' WHERE id='fresh';"]);
    expect(value(file, "SELECT role_slots_used||'|'||rescans_used||'|'||ats_scans_used||'|'||tailoring_used||'|'||exports_used FROM resume_usage_ledger"))
      .toBe('1|3|0|0|0');
  });

  it('grants each order exactly once across later purchases and old-order toggles', () => {
    const file = migrate(`
      INSERT INTO orders VALUES ('old','resume',NULL,'u','paid','active','2026-08-10');
      INSERT INTO orders VALUES ('new','resume',NULL,'u','pending','pending','2026-08-13');
      INSERT INTO resume_usage_ledger VALUES ('user:u',0,1,2,3,4,'active','2026-08-10','old');
    `);
    execFileSync('sqlite3', [file, `
      UPDATE orders SET status='paid',entitlement='active',updated_at='2026-08-13T01:00:00Z' WHERE id='new';
      UPDATE resume_usage_ledger SET ats_scans_used=2,tailoring_used=3,exports_used=5;
      UPDATE orders SET entitlement='revoked' WHERE id='old';
      UPDATE orders SET entitlement='active',updated_at='2026-08-13T02:00:00Z' WHERE id='old';
    `]);
    expect(value(file, "SELECT ats_scans_used||'|'||tailoring_used||'|'||exports_used||'|'||allowance_order_id FROM resume_usage_ledger"))
      .toBe('2|3|5|new');
    expect(value(file, "SELECT COUNT(*) FROM resume_allowance_grant_history"))
      .toBe('2');
  });

  it('supports an exact per-subject top-up and resets the custom limit on a fresh paid Pack', () => {
    const file = migrate(`
      INSERT INTO orders VALUES ('fresh','resume',NULL,'u','pending','pending','2026-08-13');
      INSERT INTO resume_usage_ledger VALUES ('user:u',0,1,0,3,0,'active','2026-08-12',NULL);
    `);
    const topup = "UPDATE resume_usage_ledger SET ats_scans_limit = 14 WHERE subject_key='user:u' AND ats_scans_used=4 AND ats_scans_limit=4;";
    execFileSync('sqlite3', [file, topup]);
    execFileSync('sqlite3', [file, topup]);
    expect(value(file, "SELECT ats_scans_used||'|'||ats_scans_limit||(CASE WHEN ats_scans_used < ats_scans_limit THEN '|available' ELSE '|exhausted' END) FROM resume_usage_ledger WHERE subject_key='user:u'"))
      .toBe('4|14|available');

    execFileSync('sqlite3', [file, "UPDATE orders SET status='paid', entitlement='active', updated_at='2026-08-13T01:00:00Z' WHERE id='fresh';"]);
    expect(value(file, "SELECT ats_scans_used||'|'||ats_scans_limit FROM resume_usage_ledger WHERE subject_key='user:u'"))
      .toBe('0|4');
  });

  it('seeds every terminal historical order, not only the ledger current pointer', () => {
    const file = migrate(`
      INSERT INTO orders VALUES ('older','resume',NULL,'u','fulfilled','revoked','2026-08-01');
      INSERT INTO orders VALUES ('latest','resume',NULL,'u','paid','active','2026-08-10');
      INSERT INTO resume_usage_ledger VALUES ('user:u',0,1,2,2,4,'active','2026-08-10','latest');
    `);
    execFileSync('sqlite3', [file, `
      UPDATE resume_usage_ledger SET ats_scans_used=3,tailoring_used=2,exports_used=4;
      UPDATE orders SET entitlement='active',updated_at='2026-08-13T02:00:00Z' WHERE id='older';
    `]);
    expect(value(file, "SELECT ats_scans_used||'|'||tailoring_used||'|'||exports_used||'|'||allowance_order_id FROM resume_usage_ledger"))
      .toBe('3|2|4|latest');
    expect(value(file, "SELECT COUNT(*) FROM resume_allowance_grant_history"))
      .toBe('2');
  });
});