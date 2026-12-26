import { score, DATA_VERSION } from '../questions';
import { score as legacyScore, DATA_VERSION as LEGACY_VERSION } from '../legacy-questions';
import { assessmentBelongsToUser, getAssessment, getAssessmentForUser, getDraft, createDraft, updateDraft, createAssessment, DraftNotFound } from './assessments';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanupAssessmentData } from './assessment-retention';
import { getWorkspaceAccess, getResumePackWorkspaceAccess } from './workspace-access';
import { checkoutGate, checkoutDecision } from './purchase-policy';
import { reconcileGrowthUpgrade } from './growth-upgrade';
import { ownedReportOrder, claimAnonymousAssessments, assessmentBelongsToSession } from './assessments';
import { claimAnonymousResumeResources, consumeResumeScanAllowance } from './resume';
import { recordIneligibleAddonPayment } from './commerce-remediation';
import { env } from './env';
import { revokeSession } from './session';
import { bindOrderPayment, updateOrderFromStripeWebhook } from './orders';

vi.mock('./env', () => ({ env: vi.fn() }));
const files = readdirSync('migrations')
  .filter((f) => f.endsWith('.sql'))
  .sort();
let sql: DatabaseSync;
afterEach(() => {
  sql?.close();
  vi.clearAllMocks();
  vi.useRealTimers();
});
function migrate(from: number, to: number) {
  for (const f of files)
    if (Number(f.slice(0, 4)) >= from && Number(f.slice(0, 4)) <= to)
      sql.exec(readFileSync('migrations/' + f, 'utf8'));
}
function fixture(legacy = false, production = false) {
  sql = new DatabaseSync(':memory:');
  if (production) {
    sql.exec(readFileSync('test/fixtures/production-schema.sql', 'utf8'));
    if (!legacy) migrate(33, 34);
  } else migrate(0, legacy ? 31 : 34);
  sql.exec(`PRAGMA foreign_keys=ON;
 INSERT INTO users (id,provider,provider_id,email,created_at,updated_at) VALUES('u','google','sim','sim@example.invalid',0,0);
INSERT INTO sessions(id,user_id,csrf_token,created_at,updated_at,expires_at) VALUES ('s','u','sim',0,0,604800);
INSERT INTO assessments(id,session_id,user_id,answers,totals,strongest,matches,created_at,updated_at) VALUES ('a','s','u','{"a":1}','{"I":5}','I','[]','2026-01-01','2026-01-01');
`);
  const db = {
    prepare(query: string) {
      const statement = sql.prepare(query);
      let params: SQLInputValue[] = [];
      return {
        bind(...values: SQLInputValue[]) {
          params = values;
          return this;
        },
        async first() {
          return statement.get(...params) ?? null;
        },
        async all<T>() {
          return { results: statement.all(...params) as T[] };
        },
        async run() {
          return { meta: statement.run(...params) };
        },
      };
    },
    async batch(ops: { run(): Promise<unknown> }[]) {
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const op of ops) results.push(await op.run());
        sql.exec('COMMIT');
        return results;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  vi.mocked(env).mockReturnValue({ DB: db } as never);
  return db;
}
const at = (day: number) => new Date(Date.UTC(2026, 0, day));
const one = (query: string) => sql.prepare(query).get();
function order(id = 'o', plan = 'resume', pending = false, assessment = 'a') {
  sql
    .prepare(
      `INSERT INTO orders(id,checkout_session_id,user_id,assessment_id,plan,amount,currency,status,entitlement,created_at,updated_at,original_order_id)
 VALUES (?,?,'u',?,?,?,'usd','checkout_pending','pending','2026-01-02','2026-01-02',?)`,
    )
    .run(
      id,
      'cs' + id,
      assessment,
      plan,
      plan === 'resume' ? 1999 : plan === 'report' ? 999 : 1000,
      plan === 'report_to_resume_addon' ? 'o' : null,
    );
  if (!pending)
    sql
      .prepare(
        "UPDATE orders SET status='fulfilled',entitlement='active',fulfilled_at='2026-01-02' WHERE id=?",
      )
      .run(id);
}
function report() {
  sql.exec(
    "INSERT INTO report_jobs(id,assessment_id,order_id,status,r2_key,created_at,updated_at) VALUES ('j','a','o','ready','sim.pdf','2026-01-02','2026-01-02')",
  );
}
function activate(days = 90) {
  const seed = `INSERT INTO growth_entitlement_activations(user_id,source_order_id,source_assessment_id,duration_days,timezone,start_local_date,expires_local_date,expiry_at,delete_at,activated_at) VALUES ('u','o','a',90,'UTC','2026-01-02','2026-04-02','2026-04-02','2026-04-16','2026-01-02');
INSERT INTO growth_action_plans(id,user_id,source_order_id,source_assessment_id,source_assessment_version,source_assessment_hash,source_snapshot_json,target_career_id,target_career_label,duration_days,cadence,timezone,status,template_version,start_local_date,expires_local_date,expiry_at,delete_at,created_at,updated_at) VALUES('p','u','o','a','v1','${'a'.repeat(64)}','{}','t','t',90,'balanced','UTC','active','v1','2026-01-02','2026-04-02','2026-04-02','2026-04-16','2026-01-02','2026-01-02')`;
  sql.exec(
    days === 90
      ? seed
      : seed
          .replaceAll('2026-04-02', '2026-02-01')
          .replaceAll('2026-04-16', '2026-02-15')
          .replaceAll(',90,', ',30,'),
  );
  sql.exec(
    "INSERT INTO growth_entitlement_consumptions(user_id,source_order_id,consumed_at) VALUES ('u','o','2026-01-02')",
  );
}
const balance = () =>
  one(
    "SELECT scan_cap-ats_scans_used as scans,tailor_cap-tailoring_used as edits,export_cap-exports_used as exports,entitlement_status as state FROM resume_usage_ledger WHERE subject_key='user:u'",
  );
const refund = (id: string) =>
  sql.prepare("UPDATE orders SET status='refunded', entitlement='revoked' WHERE id=?").run(id);
const use = () =>
  sql.exec(
    "UPDATE resume_usage_ledger SET ats_scans_used=ats_scans_used+1,tailoring_used=tailoring_used+1,exports_used=exports_used+1 WHERE subject_key='user:u'",
  );

describe('paid lifecycle on migrated SQLite with foreign keys', () => {
  it('preserves orders, versioned plan dates and used balances during upgrade from 0031', async () => {
    const db = fixture(true);
    order();
    report();
    activate();
    use();
    const snapshot = () =>
      [
        'orders',
        'assessments',
        'growth_action_plans',
        'report_jobs',
        'sessions',
        'growth_entitlement_activations',
      ].map((t) => one('SELECT * FROM ' + t));
    const old = snapshot();
    await expect(cleanupAssessmentData(db, { delete: vi.fn() }, at(40))).rejects.toThrow(
      'retention_migration_required',
    );
    migrate(33, 34);
    expect(snapshot()).toEqual(old);
    expect(balance()).toEqual({ scans: 3, edits: 2, exports: 4, state: 'active' });
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    order('new');
    expect(balance()).toMatchObject({ scans: 7, edits: 5, exports: 9 });
    refund('new');
    expect(balance()).toMatchObject({ scans: 3, edits: 2, exports: 4 });
  });
  it('logs out, keeps the 90-day plan, retires the PDF and retries only storage deletion', async () => {
    const db = fixture();
    order();
    activate();
    report();
    await revokeSession('s');
    expect(one('SELECT expires_at,csrf_token FROM sessions')).toEqual({ expires_at: 0, csrf_token: '' });
    const bucket = {
      delete: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined),
    };
    await cleanupAssessmentData(db, bucket, at(9));
    expect(one('SELECT r2_key FROM report_jobs')?.r2_key).toBe('sim.pdf');
    expect((await getWorkspaceAccess(db, 'u', at(9))).access).toBe('active');
    await cleanupAssessmentData(db, bucket, at(34));
    expect(one('SELECT attempts FROM report_object_deletions')?.attempts).toBe(1);
    expect(one('SELECT answers,totals FROM assessments')).toEqual({ answers: '{}', totals: '{"I":5}' });
    expect(one('SELECT assessment_id FROM orders')?.assessment_id).toBe('a');
    const result = await getWorkspaceAccess(db, 'u', at(34));
    expect(result.capabilities.fullReport.state).toBe('expired');
    expect(result.access).toBe('active');
    expect(await cleanupAssessmentData(db, bucket, at(35))).toBe(1);
    expect(await cleanupAssessmentData(db, bucket, at(36))).toBe(0);
    expect(bucket.delete).toHaveBeenCalledTimes(2);
    expect((await getResumePackWorkspaceAccess(db, 'u', at(92))).reasonCode).toBe('EXPIRED');
    expect((await getWorkspaceAccess(db, 'other', at(10))).product).toBeNull();
  });
  it('purges unreferenced free data after retention', async () => {
    const db = fixture();
    await cleanupAssessmentData(db, { delete: vi.fn() }, at(33));
    expect(one('SELECT id FROM assessments')).toBeUndefined();
    expect(one('SELECT id FROM sessions')).toBeUndefined();
  });
  it('enforces consumed plans without blocking separate coach and job rights', async () => {
    const db = fixture();
    order();
    sql.exec(
      "INSERT INTO growth_entitlement_consumptions(user_id,source_order_id,consumed_at) VALUES ('u','o','2026-01-02')",
    );
    const a = await getWorkspaceAccess(db, 'u', at(140));
    expect(a.reasonCode).toBe('EXPIRED');
    expect(a.capabilities.jobFeed.state).toBe('available');
    expect(a.capabilities.careerCoach.limit).toBe(5);
  });
  it('retains a valid earlier plan across purchases and only withdraws unused credits on refund', async () => {
    const db = fixture();
    order();
    activate();
    use();
    order('p2');
    use();
    expect(balance()).toEqual({ scans: 6, edits: 4, exports: 8, state: 'active' });
    expect((await getWorkspaceAccess(db, 'u', at(15))).sourceOrderId).toBe('o');
    refund('o');
    expect(balance()).toMatchObject({ scans: 4, edits: 3, exports: 5 });
    refund('p2');
    expect(balance()).toMatchObject({ scans: 0, edits: 0, exports: 0, state: 'revoked' });
    order('p3');
    expect(balance()).toMatchObject({ scans: 4, edits: 3, exports: 5 });
  });
  it('prevents repeated settlement, different payment IDs, late expiry or restored revoked grants', async () => {
    fixture();
    order('o', 'resume', true);
    await bindOrderPayment('cso', 'pi', 1999);
    await expect(bindOrderPayment('cso', 'other', 1999)).rejects.toThrow('order_payment_binding_conflict');
    await updateOrderFromStripeWebhook('cso', 'complete');
    use();
    await updateOrderFromStripeWebhook('cso', 'complete');
    await updateOrderFromStripeWebhook('cso', 'expired');
    expect(balance()).toMatchObject({ scans: 3, edits: 2, exports: 4 });
    refund('o');
    await updateOrderFromStripeWebhook('cso', 'complete');
    expect(balance()?.state).toBe('revoked');
  });
  it('rejects overdraw and restores a failed debit', () => {
    fixture();
    order();
    use();
    use();
    use();
    expect(() => use()).toThrow('invalid_quota_debit');
    expect(balance()).toMatchObject({ scans: 1, edits: 0, exports: 2 });
    sql.exec('UPDATE resume_usage_ledger SET tailoring_used=tailoring_used-1');
    expect(balance()?.edits).toBe(1);
    use();
    expect(balance()?.edits).toBe(0);
  });
  it('uses original plan start and base report for the upgrade', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(10));
    const db = fixture();
    order('o', 'report');
    report();
    activate(30);
    order('up', 'report_to_resume_addon', true);
    sql.exec("UPDATE orders SET status='paid',entitlement='active' WHERE id='up'");
    await reconcileGrowthUpgrade('up', db as never);
    const a = await getWorkspaceAccess(db, 'u', at(50));
    expect(a.access).toBe('active');
    expect(a.sourceOrderId).toBe('o');
    expect(a.upgradeOrderId).toBe('up');
    expect(a.capabilities.fullReport.state).toBe('available');
    expect(a.expiresAt).toMatch(/^2026-04-02/);
    expect(balance()?.scans).toBe(4);
    refund('up');
    expect((await getWorkspaceAccess(db, 'u', at(15))).product).toBe('career_report');
    expect(balance()?.state).toBe('revoked');
  });
  it('keeps paid files and raw data untouched with the rollout switch off', async () => {
    const db = fixture();
    order();
    report();
    const bucket = { delete: vi.fn() };
    await cleanupAssessmentData(db, bucket, at(150), false);
    expect(one('SELECT r2_key FROM report_jobs')?.r2_key).toBe('sim.pdf');
    expect(one('SELECT answers FROM assessments')?.answers).toBe('{"a":1}');
    expect(bucket.delete).not.toHaveBeenCalled();
  });
  it('claims anonymous answers once, expires the old credential and keeps owner-only report access', async () => {
    const db = fixture();
    sql.exec('UPDATE sessions SET user_id=NULL; UPDATE assessments SET user_id=NULL');
    expect(await claimAnonymousAssessments('s', 'u')).toBe(1);
    expect(await claimAnonymousAssessments('s', 'other')).toBe(0);
    expect(await assessmentBelongsToSession('a', 's')).toBe(false);
    await claimAnonymousResumeResources({ id: 's', userId: null } as never, 'u');
    order();
    report();
    await cleanupAssessmentData(db, { delete: vi.fn() }, at(9));
    expect(await ownedReportOrder('a', { id: 's2', userId: 'u' })).toBe('o');
    expect(await ownedReportOrder('a', { id: 's', userId: null })).toBeNull();
    expect(await ownedReportOrder('a', { id: 's2', userId: 'other' })).toBeNull();
  });
  it('preserves legacy anonymous paid credits alongside an existing account after login', async () => {
    const db = fixture();
    order();
    use();
    sql.exec(
      "UPDATE sessions SET user_id=NULL; INSERT INTO assessments(id,session_id,answers,totals,strongest,matches,created_at,updated_at) VALUES ('anon','s','{}','{}','I','[]','2026-01-03','2026-01-03'); INSERT INTO orders(id,checkout_session_id,session_id,assessment_id,plan,amount,currency,status,entitlement,created_at,updated_at) VALUES ('old','csold','s','anon','resume',1999,'usd','checkout_pending','pending','2026-01-03','2026-01-03'); UPDATE orders SET status='fulfilled',entitlement='active' WHERE id='old'; UPDATE resume_usage_ledger SET ats_scans_used=1 WHERE subject_key='session:s'",
    );
    await claimAnonymousAssessments('s', 'u');
    await claimAnonymousResumeResources({ id: 's', userId: null } as never, 'u');
    expect(balance()).toMatchObject({ scans: 6, edits: 5, exports: 9 });
    expect((await getWorkspaceAccess(db, 'u')).atsRemaining).toMatchObject({
      scans: 6,
      tailoring: 5,
      exports: 9,
    });
    refund('old');
    expect(balance()).toMatchObject({ scans: 3, edits: 2, exports: 4 });
  });
  it('queues the dependent refund once without touching an independent purchase', async () => {
    fixture();
    order('o', 'report');
    order('up', 'report_to_resume_addon');
    order('separate');
    await recordIneligibleAddonPayment('up', 'late_duplicate');
    expect(one('SELECT COUNT(*) AS n FROM refund_outbox')?.n).toBe(0);
    refund('o');
    refund('o');
    expect(one("SELECT COUNT(*) AS n FROM refund_outbox WHERE order_id='up'")?.n).toBe(1);
    expect(balance()).toMatchObject({ scans: 4, edits: 3, exports: 5, state: 'active' });
  });
  it('deduplicates an ineligible paid upgrade and does not issue allowances', async () => {
    fixture();
    order('o', 'report');
    order('up', 'report_to_resume_addon', true);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await recordIneligibleAddonPayment('up', 'outside_window');
      await recordIneligibleAddonPayment('up', 'replay');
    } finally {
      vi.useRealTimers();
    }
    expect(one("SELECT COUNT(*) AS n FROM refund_outbox WHERE order_id='up'")?.n).toBe(1);
    expect(one('SELECT COUNT(*) AS n FROM resume_credit_lots')?.n).toBe(0);
  });
  it('releases an expired checkout only after a verified response', async () => {
    const db = fixture();
    order('o', 'report', true);
    const check = (state: string) => checkoutDecision(db, 'u', 'a', 'report', undefined,
      async () => ({status: state, url: null}), id => updateOrderFromStripeWebhook(id, 'expired'));
    expect(await check('complete')).toBe('prior_checkout_processing');
    expect(await check('expired')).toBe('create');
    expect(one("SELECT status FROM orders WHERE id='o'")?.status).toBe('failed');
  });
  it('matches the production schema and preserves paid records when the original session is deleted', async () => {
    const db = fixture(false, true);
    order();
    report();
    await revokeSession('s');
    await cleanupAssessmentData(db, { delete: vi.fn() }, at(8), false);
    expect(one("SELECT session_id,user_id FROM assessments WHERE id='a'")).toEqual({session_id:null,user_id:'u'});
    expect(one("SELECT assessment_id FROM orders WHERE id='o'")?.assessment_id).toBe('a');
    expect(await ownedReportOrder('a',{id:'new-session',userId:'u'})).toBe('o');
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('preserves a 14-scan limit and quarantines the two conflicting production ledger patterns', async () => {
    const db = fixture(true, true);
    order('o','report');
    report();
    order('up','report_to_resume_addon');
    sql.exec(`
      UPDATE resume_usage_ledger SET entitlement_status=CASE WHEN EXISTS (
        SELECT 1 FROM orders WHERE plan='resume' AND user_id='u' AND entitlement='active'
      ) THEN 'active' ELSE 'revoked' END WHERE subject_key='user:u';
      UPDATE resume_usage_ledger SET allowance_order_id=NULL, ats_scans_limit=14,
        anonymous_scans_used=1, ats_scans_used=4, tailoring_used=2, exports_used=4 WHERE subject_key='user:u';
      INSERT INTO resume_usage_ledger(subject_key, entitlement_status, exports_used, updated_at)
        VALUES('session:s','active',2,'2026-01-02');
    `);
    const ledgerSnapshot = () => sql.prepare("SELECT subject_key,entitlement_status,ats_scans_limit,ats_scans_used,tailoring_used,exports_used,allowance_order_id FROM resume_usage_ledger ORDER BY subject_key").all();
    const prior = ledgerSnapshot();
    migrate(33,34);
    expect(ledgerSnapshot()).toEqual(prior);
    expect(balance()).toEqual({ scans: 10, edits: 1, exports: 1, state: 'revoked' });
    expect(one("SELECT COUNT(*) AS n FROM resume_usage_ledger WHERE access_hold=1")?.n).toBe(2);
    expect(one('SELECT COUNT(*) AS n FROM resume_credit_lots')?.n).toBe(0);
    expect(await ownedReportOrder('a',{id:'s',userId:'u'})).toBe('o');
    const workspace = await getWorkspaceAccess(db,'u',at(10));
    expect(workspace.atsReviewRequired).toBe(true);
    expect(workspace.atsRemaining).toBeUndefined();
    await updateOrderFromStripeWebhook('csup','complete');
    expect(ledgerSnapshot()).toEqual(prior);
    const allocation = await consumeResumeScanAllowance({id:'s',userId:null} as never);
    expect(allocation.paid).toBe(false);
    expect(ledgerSnapshot()).toEqual(prior);
  });

  it('keeps a healthy upgraded account active when it claims anonymous resources', async () => {
    fixture(true, true);
    order('o','report');
    order('up','report_to_resume_addon');
    sql.exec(`UPDATE sessions SET user_id=NULL;
      UPDATE resume_usage_ledger SET ats_scans_limit=14, ats_scans_used=4 WHERE subject_key='user:u';
      INSERT INTO resume_usage_ledger(subject_key,anonymous_scans_used,updated_at) VALUES('session:s',1,'2026-01-02');`);
    migrate(33,34);
    await claimAnonymousResumeResources({id:'s',userId:null} as never,'u');
    expect(balance()).toEqual({scans:10,edits:3,exports:5,state:'active'});
    expect(one("SELECT anonymous_scans_used FROM resume_usage_ledger WHERE subject_key='user:u'")?.anonymous_scans_used).toBe(1);
  });
  it('retains and spends a verified topped-up ledger beyond the old four-scan limit', async () => {
    const db = fixture(true, true);
    order();
    sql.exec("UPDATE resume_usage_ledger SET ats_scans_limit=14,ats_scans_used=4 WHERE subject_key='user:u'");
    migrate(33,34);
    expect((await getWorkspaceAccess(db,'u',at(10))).atsRemaining?.scans).toBe(10);
    const scan = await consumeResumeScanAllowance({id:'s',userId:'u'} as never);
    expect(scan.paid).toBe(true);
    expect(balance()?.scans).toBe(9);
    order('separate');
    expect(balance()?.scans).toBe(13);
    refund('separate');
    expect(balance()?.scans).toBe(9);
  });
  it('serializes checkouts, verifies prior sessions and protects the upgrade window', async () => {
    const db = fixture();
    const release = await checkoutGate(db, 'u', 'a', 1000);
    expect(await checkoutGate(db, 'u', 'a', 1001)).toBeNull();
    const next = await checkoutGate(db, 'u', 'a', 1121);
    await release!();
    expect(await checkoutGate(db, 'u', 'a', 1122)).toBeNull();
    await next!();
    order('o', 'report', true);
    const inspect = vi.fn().mockResolvedValue({ status: 'open', url: 'https://checkout.invalid' });
    const check = (plan: 'report' | 'resume', day = 10) =>
      checkoutDecision(db, 'u', 'a', plan, undefined, inspect, vi.fn(), at(day).getTime());
    expect(await check('report')).toEqual({ url: 'https://checkout.invalid' });
    expect(await check('resume')).toBe('prior_checkout_processing');
    sql.exec("UPDATE orders SET status='fulfilled',entitlement='active',fulfilled_at='2026-01-02'");
    expect(await check('resume', 32)).toBe('upgrade_available');
    expect(await check('report')).toBe('already_owned');
    expect(await check('resume', 33)).toBe('create');
  });
});

describe('question-bank upgrade on production DDL', () => {
  const originals = Object.fromEntries(Array.from({length:40}, (_,i)=>[i+1,(i%5)+1]));
  const newer = { ...originals, 2:5, 21:5, 33:5 };
  const ledgerSnapshot = () => Object.fromEntries([
    'orders', 'report_jobs', 'resume_usage_ledger', 'resume_credit_lots',
    'resume_credit_owners', 'coach_ledgers', 'growth_entitlement_activations',
  ].map(t => [t, sql.prepare('SELECT * FROM ' + t).all()]));

  it('preserves the purchased snapshot, order, scan and download rights while both versions submit', async () => {
    fixture(true,true);
    sql.exec(`UPDATE assessments SET strongest='skills', totals='{"skills":60}', matches='["Data Analyst"]' WHERE id='a'`);
    order(); report();
    sql.exec(`UPDATE resume_usage_ledger SET ats_scans_limit=14, ats_scans_used=4, tailoring_used=2, exports_used=4 WHERE subject_key='user:u'`);
    migrate(33,34);
    const before = ledgerSnapshot();
    const old = one("SELECT * FROM assessments WHERE id='a'");
    expect(before.resume_credit_lots[0]).toMatchObject({scans:10,tailoring:1,exports:1});
    expect(await getAssessmentForUser('a','u')).toMatchObject({matches:['Data Analyst'], scoring:{matches:['Data Analyst']}});
    const first = await createDraft('s',{1:1});
    const second = await createDraft('s',{1:3},DATA_VERSION);
    expect((await getDraft(first.id,'s'))?.dataVersion).toBe(LEGACY_VERSION);
    expect((await getDraft(second.id,'s'))?.dataVersion).toBe(DATA_VERSION);
    await updateDraft(second.id,'s',{1:4},DATA_VERSION);
    const v3 = await createAssessment('s','u',newer,second.id,DATA_VERSION);
    const v2 = await createAssessment('s','u',originals,first.id);
    expect((await getAssessmentForUser(v2.id,'u'))?.scoring).toEqual(legacyScore(originals));
    expect((await getAssessmentForUser(v3.id,'u'))?.scoring).toEqual(score(newer));
    expect(await getAssessmentForUser(v3.id,'someone-else')).toBeNull();
    expect(await getAssessment(v3.id,'s')).toBeNull();
    expect(await getDraft(first.id,'s')).toBeNull();
    expect(await getDraft(second.id,'s')).toBeNull();
    expect(await ownedReportOrder('a',{id:'s',userId:'u'})).toBe('o');
    expect(await ownedReportOrder(v3.id,{id:'s',userId:'u'})).toBeNull();
    expect(await ownedReportOrder('a',{id:'s',userId:'not-u'})).toBeNull();
    expect(one("SELECT * FROM assessments WHERE id='a'")).toEqual(old);
    expect(ledgerSnapshot()).toEqual(before);
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('refuses a mismatched, foreign or already consumed draft without consuming another session’s answers',async()=>{
    fixture(false,true);
    const d=await createDraft('s',{1:2},DATA_VERSION);
    await expect(updateDraft(d.id,'s',{1:1})).rejects.toThrow('version mismatch');
    await expect(createAssessment('s','u',originals,d.id)).rejects.toThrow('version mismatch');
    await expect(updateDraft(d.id,'other',{1:1},DATA_VERSION)).rejects.toBeInstanceOf(DraftNotFound);
    await expect(createAssessment('other',null,newer,d.id,DATA_VERSION)).rejects.toBeInstanceOf(DraftNotFound);
    expect((await getDraft(d.id,'s'))?.answers).toEqual({1:2});
    await createAssessment('s','u',newer,d.id,DATA_VERSION);
    await expect(createAssessment('s','u',newer,d.id,DATA_VERSION)).rejects.toBeInstanceOf(DraftNotFound);
    expect(one('SELECT COUNT(*) AS n FROM assessments')?.n).toBe(2);
  });

  it('rolls back the entire submission if draft cleanup fails and keeps the original draft usable',async()=>{
    fixture(false,true);
    const d=await createDraft('s',{1:2},DATA_VERSION);
    sql.exec("CREATE TRIGGER sim_failure BEFORE DELETE ON assessment_drafts BEGIN SELECT RAISE(ABORT,'sim_cleanup'); END;");
    await expect(createAssessment('s','u',newer,d.id,DATA_VERSION)).rejects.toThrow('sim_cleanup');
    expect(await getDraft(d.id,'s')).toEqual(d);
    expect(one('SELECT COUNT(*) AS n FROM assessments')?.n).toBe(1);
    sql.exec('DROP TRIGGER sim_failure');
    expect((await createAssessment('s','u',newer,d.id,DATA_VERSION)).dataVersion).toBe(DATA_VERSION);
  });

  it('reads versioned legacy snapshots verbatim and never substitutes a result for an expired one',async()=>{
    fixture(false,true);
    const original=await createAssessment('s','u',originals);
    const frozen={...original.scoring,matches:['Historical choice'],careerMatches:[{title:'Historical choice',matchScore:71}]};
    sql.prepare("UPDATE assessments SET matches=?,result_json=? WHERE id=?")
       .run(JSON.stringify(frozen.matches),JSON.stringify(frozen),original.id);
    const before=sql.prepare('SELECT * FROM assessments WHERE id=?').get(original.id);
    expect((await getAssessmentForUser(original.id,'u'))?.scoring).toEqual(frozen);
    expect(await assessmentBelongsToUser('a','u',true)).toBe(false);
    expect(sql.prepare('SELECT * FROM assessments WHERE id=?').get(original.id)).toEqual(before);
  });
});
