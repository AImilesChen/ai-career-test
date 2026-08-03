import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const migration = readFileSync(`${process.cwd()}/migrations/0019_workspace_entitlement_integrity.sql`, 'utf8');
const activeGuardMigration = readFileSync(`${process.cwd()}/migrations/0020_growth_provenance_active_guard.sql`, 'utf8');
const activeGuardRollback = readFileSync(`${process.cwd()}/scripts/rollback-0020-growth-provenance-active-guard.sql`, 'utf8');
const rollback = readFileSync(`${process.cwd()}/scripts/rollback-0019-workspace-entitlement-integrity.sql`, 'utf8');
const dirs: string[] = [];

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), 'workspace-entitlement-'));
  dirs.push(dir);
  const file = path.join(dir, 'test.sqlite');
  execFileSync('sqlite3', [file, `
    PRAGMA foreign_keys=ON;
    CREATE TABLE orders(
      id TEXT PRIMARY KEY, plan TEXT NOT NULL, user_id TEXT, assessment_id TEXT,
      status TEXT NOT NULL, entitlement TEXT NOT NULL, original_order_id TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE growth_entitlement_activations(
      user_id TEXT NOT NULL, source_order_id TEXT NOT NULL, source_assessment_id TEXT,
      duration_days INTEGER NOT NULL, start_local_date TEXT NOT NULL,
      expires_local_date TEXT NOT NULL, expiry_at TEXT NOT NULL, activated_at TEXT NOT NULL,
      PRIMARY KEY(user_id,source_order_id)
    );
    CREATE TABLE growth_action_plans(
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, source_order_id TEXT,
      source_assessment_id TEXT, duration_days INTEGER NOT NULL,
      expires_local_date TEXT NOT NULL, expiry_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('draft','active','paused','completed','archived_readonly','revoked_locked','deletion_requested','deleted')),
      updated_at TEXT NOT NULL
    );
    CREATE TABLE growth_checkins(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,plan_id TEXT NOT NULL);
    CREATE TABLE growth_weekly_reviews(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,plan_id TEXT NOT NULL);
    CREATE TABLE growth_share_events(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,plan_id TEXT NOT NULL);
    CREATE TABLE refund_outbox(
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL, report_job_id TEXT,
      reason TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      stripe_refund_id TEXT, last_error_code TEXT, next_attempt_at TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      UNIQUE(order_id,reason)
    );
  `]);
  return file;
}

function execute(file: string, sql: string) {
  return execFileSync('sqlite3', [file, `\n${sql}`], { encoding: 'utf8' });
}

function query<T>(file: string, sql: string): T[] {
  const output = execFileSync('sqlite3', ['-json', file, sql], { encoding: 'utf8' }).trim();
  return output ? JSON.parse(output) as T[] : [];
}

function seedValidAddon(file: string) {
  execute(file, `
    INSERT INTO orders VALUES('report-1','report','user-1','assessment-1','fulfilled','active',NULL,'2026-08-01T00:00:00.000Z');
    INSERT INTO orders VALUES('addon-1','report_to_resume_addon','user-1','assessment-1','fulfilled','active','report-1','2026-08-01T00:00:00.000Z');
  `);
}

describe('0019 workspace entitlement integrity migration', () => {
  it('audits and repairs activation/plan drift and restores every changed plan field on rollback', () => {
    const file = fixture();
    seedValidAddon(file);
    execute(file, `
      INSERT INTO growth_entitlement_activations VALUES(
        'user-1','addon-1','assessment-1',90,'2026-08-01','2026-10-30','2026-10-30T00:00:00.000Z','2026-08-01T00:00:00.000Z'
      );
      INSERT INTO growth_action_plans VALUES(
        'plan-1','user-1','report-1','assessment-1',30,'2026-08-31','2026-08-31T00:00:00.000Z','active','2026-08-01T00:00:00.000Z'
      );
    `);

    execute(file, migration);
    expect(query(file, 'SELECT duration_days,expires_local_date,expiry_at FROM growth_action_plans')).toEqual([{
      duration_days: 90, expires_local_date: '2026-10-30', expiry_at: '2026-10-30T00:00:00.000Z',
    }]);
    expect(query<{ audit_count: number }>(file, 'SELECT COUNT(*) AS audit_count FROM entitlement_consistency_audit')).toEqual([{ audit_count: 1 }]);

    execute(file, rollback);
    expect(query(file, 'SELECT duration_days,expires_local_date,expiry_at FROM growth_action_plans')).toEqual([{
      duration_days: 30, expires_local_date: '2026-08-31', expiry_at: '2026-08-31T00:00:00.000Z',
    }]);
  });

  it('repairs a local-expiry-only drift instead of leaving the 90-day contract ambiguous', () => {
    const file = fixture();
    seedValidAddon(file);
    execute(file, "INSERT INTO growth_entitlement_activations VALUES('user-1','addon-1','assessment-1',90,'2026-08-01','2026-10-30','2026-10-30T00:00:00.000Z','2026-08-01T00:00:00.000Z');");
    execute(file, "INSERT INTO growth_action_plans VALUES('plan-1','user-1','report-1','assessment-1',90,'2026-10-29','2026-10-30T00:00:00.000Z','active','2026-08-01T00:00:00.000Z');");

    execute(file, migration);
    expect(query(file, "SELECT expires_local_date FROM growth_action_plans WHERE id='plan-1'")).toEqual([{ expires_local_date: '2026-10-30' }]);
    expect(query(file, 'SELECT COUNT(*) AS count FROM entitlement_consistency_audit')).toEqual([{ count: 1 }]);
  });

  it('quarantines an active pack whose activation is not the promised 90 days', () => {
    const file = fixture();
    seedValidAddon(file);
    execute(file, "INSERT INTO growth_entitlement_activations VALUES('user-1','addon-1','assessment-1',30,'2026-08-01','2026-08-31','2026-08-31T00:00:00.000Z','2026-08-01T00:00:00.000Z')");
    execute(file, "INSERT INTO growth_action_plans VALUES('plan-1','user-1','report-1','assessment-1',30,'2026-08-31','2026-08-31T00:00:00.000Z','active','2026-08-01T00:00:00.000Z')");

    execute(file, migration);
    expect(query(file, "SELECT status FROM growth_action_plans WHERE id='plan-1'")).toEqual([{ status: 'revoked_locked' }]);
    expect(query(file, 'SELECT repair_code FROM entitlement_consistency_audit')).toEqual([{ repair_code: 'quarantine_invalid_resume_pack_activation_v1' }]);
    execute(file, rollback);
    expect(query(file, "SELECT duration_days,status FROM growth_action_plans WHERE id='plan-1'")).toEqual([{ duration_days: 30, status: 'active' }]);
  });

  it('downgrades the shared base plan instead of locking it when only the add-on is revoked', () => {
    const file = fixture();
    seedValidAddon(file);
    execute(file, "INSERT INTO growth_entitlement_activations VALUES('user-1','report-1','assessment-1',30,'2026-08-01','2026-08-31','2026-08-31T00:00:00.000Z','2026-08-01T00:00:00.000Z')");
    execute(file, "INSERT INTO growth_entitlement_activations VALUES('user-1','addon-1','assessment-1',90,'2026-08-01','2026-10-30','2026-10-30T00:00:00.000Z','2026-08-01T00:00:00.000Z')");
    execute(file, "INSERT INTO growth_action_plans VALUES('plan-1','user-1','report-1','assessment-1',90,'2026-10-30','2026-10-30T00:00:00.000Z','active','2026-08-01T00:00:00.000Z')");
    execute(file, migration);

    execute(file, "UPDATE orders SET entitlement='revoked',status='refunded',updated_at='2026-08-03T00:00:00.000Z' WHERE id='addon-1'");
    expect(query(file, "SELECT duration_days,expires_local_date,expiry_at,status FROM growth_action_plans WHERE id='plan-1'")).toEqual([{
      duration_days: 30, expires_local_date: '2026-08-31', expiry_at: '2026-08-31T00:00:00.000Z', status: 'active',
    }]);
  });

  it('rejects invalid add-on families on insert and update', () => {
    const file = fixture();
    seedValidAddon(file);
    execute(file, migration);
    expect(() => execute(file, "INSERT INTO orders VALUES('bad-addon','report_to_resume_addon','other-user','assessment-1','fulfilled','active','report-1','2026-08-01T00:00:00.000Z')")).toThrow(/invalid_addon_order_family/);
    expect(() => execute(file, "UPDATE orders SET assessment_id='other-assessment' WHERE id='addon-1'")).toThrow(/invalid_addon_order_family/);
  });

  it('rejects activation provenance changes that leave the order family', () => {
    const file = fixture();
    seedValidAddon(file);
    execute(file, migration);
    execute(file, "INSERT INTO growth_entitlement_activations VALUES('user-1','addon-1','assessment-1',90,'2026-08-01','2026-10-30','2026-10-30T00:00:00.000Z','2026-08-01T00:00:00.000Z')");
    expect(() => execute(file, "UPDATE growth_entitlement_activations SET source_assessment_id='other-assessment' WHERE source_order_id='addon-1'")).toThrow(/invalid_activation_order_family/);
  });

  it('revokes derived add-on and growth access when the base report is revoked', () => {
    const file = fixture();
    seedValidAddon(file);
    execute(file, "INSERT INTO growth_action_plans VALUES('plan-1','user-1','report-1','assessment-1',90,'2026-10-30','2026-10-30T00:00:00.000Z','active','2026-08-01T00:00:00.000Z')");
    execute(file, migration);
    execute(file, "UPDATE orders SET entitlement='revoked',updated_at='2026-08-03T00:00:00.000Z' WHERE id='report-1'");
    expect(query(file, "SELECT entitlement FROM orders WHERE id='addon-1'")).toEqual([{ entitlement: 'revoked' }]);
    expect(query(file, "SELECT status FROM growth_action_plans WHERE id='plan-1'")).toEqual([{ status: 'revoked_locked' }]);
    expect(query(file, "SELECT order_id,reason,status FROM refund_outbox WHERE order_id='addon-1'")).toEqual([{
      order_id: 'addon-1', reason: 'base_order_revoked', status: 'pending',
    }]);
  });

  it('0020 atomically rejects activation and plan writes after either family order is revoked, then restores 0019 guards on rollback', () => {
    const file = fixture();
    seedValidAddon(file);
    execute(file, migration);
    execute(file, activeGuardMigration);
    execute(file, "INSERT INTO growth_action_plans VALUES('plan-existing','user-1','report-1','assessment-1',90,'2026-10-30','2026-10-30T00:00:00.000Z','active','2026-08-01T00:00:00.000Z')");
    execute(file, "INSERT INTO growth_weekly_reviews VALUES('review-existing','user-1','plan-existing')");

    execute(file, "UPDATE orders SET status='refunded',entitlement='revoked' WHERE id='addon-1'");
    expect(() => execute(file, "INSERT INTO growth_entitlement_activations VALUES('user-1','addon-1','assessment-1',90,'2026-08-01','2026-10-30','2026-10-30T00:00:00.000Z','2026-08-01T00:00:00.000Z')"))
      .toThrow(/inactive_activation_order_family/);

    execute(file, "UPDATE orders SET status='fulfilled',entitlement='active' WHERE id='addon-1'");
    execute(file, "UPDATE orders SET status='refunded',entitlement='revoked' WHERE id='report-1'");
    expect(() => execute(file, "UPDATE growth_action_plans SET status='active' WHERE id='plan-existing'"))
      .toThrow(/inactive_growth_plan_order/);
    expect(() => execute(file, "INSERT INTO growth_checkins VALUES('checkin-race','user-1','plan-existing')"))
      .toThrow(/inactive_growth_plan/);
    expect(() => execute(file, "INSERT INTO growth_weekly_reviews VALUES('review-race','user-1','plan-existing')"))
      .toThrow(/inactive_growth_plan/);
    expect(() => execute(file, "UPDATE growth_weekly_reviews SET user_id='user-1' WHERE id='review-existing'"))
      .toThrow(/inactive_growth_plan/);
    expect(() => execute(file, "INSERT INTO growth_share_events VALUES('share-race','user-1','plan-existing')"))
      .toThrow(/inactive_growth_plan/);
    expect(() => execute(file, "INSERT INTO growth_action_plans VALUES('plan-race','user-1','report-1','assessment-1',90,'2026-10-30','2026-10-30T00:00:00.000Z','active','2026-08-01T00:00:00.000Z')"))
      .toThrow(/inactive_growth_plan_order/);

    execute(file, activeGuardRollback);
    expect(() => execute(file, "INSERT INTO growth_entitlement_activations VALUES('user-1','report-1','assessment-1',30,'2026-08-01','2026-08-31','2026-08-31T00:00:00.000Z','2026-08-01T00:00:00.000Z')"))
      .not.toThrow();
  });
});
