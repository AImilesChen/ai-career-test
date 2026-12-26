import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkoutRequestKey, checkoutStripeOperationKey, checkoutUserId, DELETE_STALE_CHECKOUT_CLAIM_SQL, RELEASE_CHECKOUT_CLAIM_SQL, shouldReplaceAddonClaim, STORE_CHECKOUT_RESPONSE_SQL, TAKE_OVER_STALE_CHECKOUT_CLAIM_SQL } from './checkout-claims';

describe('add-on checkout idempotency', () => {
  it('requires a signed-in Google account before any checkout can be created', () => {
    expect(checkoutUserId(null)).toBeNull();
    expect(checkoutUserId({ userId: null })).toBeNull();
    expect(checkoutUserId({ userId: 'user-1' })).toBe('user-1');
  });
  it('uses one server-owned operation key across clients and entry points', () => {
    const first = checkoutRequestKey('user-1', 'assessment-1', 'report_to_resume_addon', 'order-1', 'client-a');
    const retry = checkoutRequestKey('user-1', 'assessment-1', 'report_to_resume_addon', 'order-2', 'client-b');
    expect(first).toBe(retry);
    expect(first).toContain('addon-current');
  });

  it('keeps independent full-price checkout requests separately idempotent', () => {
    expect(checkoutRequestKey('user-1', 'assessment-1', 'report', undefined, 'client-a'))
      .not.toBe(checkoutRequestKey('user-1', 'assessment-1', 'report', undefined, 'client-b'));
  });

  it('replays a completed claim until Stripe confirms that the prior session expired', () => {
    const now = 2_000_000;
    expect(shouldReplaceAddonClaim(now - (24 * 60 * 60) + 1, true, now, 'expired')).toBe(false);
    expect(shouldReplaceAddonClaim(now - 24 * 60 * 60, true, now, null)).toBe(false);
    expect(shouldReplaceAddonClaim(now - 24 * 60 * 60, true, now, 'complete')).toBe(false);
    expect(shouldReplaceAddonClaim(now - 24 * 60 * 60, true, now, 'expired')).toBe(true);
  });

  it('recovers an abandoned in-progress claim after one minute', () => {
    const now = 2_000_000;
    expect(shouldReplaceAddonClaim(now - 59, false, now)).toBe(false);
    expect(shouldReplaceAddonClaim(now - 60, false, now)).toBe(true);
  });

  it('keeps one Stripe operation generation across claim owners and changes it only for a new generation', () => {
    const key = checkoutRequestKey('user-1', 'assessment-1', 'report_to_resume_addon', 'order-1', 'client-a');
    expect(checkoutStripeOperationKey(key, 'stripe-generation-1'))
      .toBe(checkoutStripeOperationKey(key, 'stripe-generation-1'));
    expect(checkoutStripeOperationKey(key, 'stripe-generation-1'))
      .not.toBe(checkoutStripeOperationKey(key, 'stripe-generation-2'));
  });

  it('takes over and releases D1 ownership without rotating the Stripe generation', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE idempotency_keys(key TEXT PRIMARY KEY,created_at INTEGER,status INTEGER,response TEXT,claim_token TEXT,stripe_token TEXT,stripe_expires_at INTEGER,stripe_original_order_id TEXT)');
    db.prepare('INSERT INTO idempotency_keys VALUES (?,?,?,?,?,?,?,?)').run('key-1', 1, 102, null, 'owner-1', 'stripe-1', 9000, 'order-1');
    expect(db.prepare(TAKE_OVER_STALE_CHECKOUT_CLAIM_SQL).run(100, 'owner-2', 'stripe-new', 9999, 'order-2', 'key-1', 1, 'owner-1').changes).toBe(1);
    expect(db.prepare('SELECT claim_token,stripe_token,stripe_expires_at,stripe_original_order_id FROM idempotency_keys WHERE key=?').get('key-1')).toEqual({
      claim_token: 'owner-2',
      stripe_token: 'stripe-1',
      stripe_expires_at: 9000,
      stripe_original_order_id: 'order-1',
    });
    expect(db.prepare(RELEASE_CHECKOUT_CLAIM_SQL).run('key-1', 'owner-1').changes).toBe(0);
    expect(db.prepare(RELEASE_CHECKOUT_CLAIM_SQL).run('key-1', 'owner-2').changes).toBe(1);
    expect(db.prepare('SELECT created_at,claim_token,stripe_token FROM idempotency_keys WHERE key=?').get('key-1')).toEqual({
      created_at: 0,
      claim_token: '',
      stripe_token: 'stripe-1',
    });
    db.close();
  });

  it('fences a stale takeover after the original owner has stored its response', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE idempotency_keys(key TEXT PRIMARY KEY,created_at INTEGER,status INTEGER,response TEXT,claim_token TEXT)');
    db.prepare('INSERT INTO idempotency_keys VALUES (?,?,?,?,?)').run('key-1', 1, 102, null, 'owner-1');
    expect(db.prepare(STORE_CHECKOUT_RESPONSE_SQL).run('{"url":"first"}', 'key-1', 'owner-1').changes).toBe(1);
    expect(db.prepare(DELETE_STALE_CHECKOUT_CLAIM_SQL).run('key-1', 1, 'owner-1').changes).toBe(0);
    db.close();
  });

  it('prevents an old owner from publishing after a successor takes the stale claim', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE idempotency_keys(key TEXT PRIMARY KEY,created_at INTEGER,status INTEGER,response TEXT,claim_token TEXT)');
    db.prepare('INSERT INTO idempotency_keys VALUES (?,?,?,?,?)').run('key-1', 1, 102, null, 'owner-1');
    expect(db.prepare(DELETE_STALE_CHECKOUT_CLAIM_SQL).run('key-1', 1, 'owner-1').changes).toBe(1);
    db.prepare('INSERT INTO idempotency_keys VALUES (?,?,?,?,?)').run('key-1', 2, 102, null, 'owner-2');
    expect(db.prepare(STORE_CHECKOUT_RESPONSE_SQL).run('{"url":"first"}', 'key-1', 'owner-1').changes).toBe(0);
    expect(db.prepare(STORE_CHECKOUT_RESPONSE_SQL).run('{"url":"second"}', 'key-1', 'owner-2').changes).toBe(1);
    db.close();
  });

  it('bridges a payable legacy checkout into the canonical key before worker deployment', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE idempotency_keys(key TEXT PRIMARY KEY,created_at INTEGER,status INTEGER,response TEXT);
      CREATE TABLE orders(id TEXT PRIMARY KEY,user_id TEXT,assessment_id TEXT,plan TEXT,status TEXT,entitlement TEXT,checkout_session_id TEXT,original_order_id TEXT);
      INSERT INTO orders VALUES('addon-1','user-1','assessment-1','report_to_resume_addon','checkout_pending','pending','cs_test_legacy','report-1');
      INSERT INTO idempotency_keys VALUES('legacy-random-key',100,200,'{"url":"https://checkout.stripe.com/c/pay/cs_test_legacy"}');
    `);
    const migration = readFileSync(`${process.cwd()}/migrations/0017_checkout_claim_ownership.sql`, 'utf8');
    db.exec(migration);
    const row = db.prepare("SELECT response,claim_token FROM idempotency_keys WHERE key='checkout:user-1:assessment-1:report_to_resume_addon:addon-current'").get() as { response: string; claim_token: string };
    expect(JSON.parse(row.response)).toEqual({
      url: 'https://checkout.stripe.com/c/pay/cs_test_legacy',
      checkoutSessionId: 'cs_test_legacy',
      originalOrderId: 'report-1',
    });
    expect(row.claim_token).toMatch(/^bridge-/);
    db.close();
  });

  it('blocks deployment instead of allowing two legacy payable add-ons for one entitlement', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE idempotency_keys(key TEXT PRIMARY KEY,created_at INTEGER,status INTEGER,response TEXT);
      CREATE TABLE orders(id TEXT PRIMARY KEY,user_id TEXT,assessment_id TEXT,plan TEXT,status TEXT,entitlement TEXT,checkout_session_id TEXT,original_order_id TEXT);
      INSERT INTO orders VALUES('addon-1','user-1','assessment-1','report_to_resume_addon','checkout_pending','pending','cs_test_1','report-1');
      INSERT INTO orders VALUES('addon-2','user-1','assessment-1','report_to_resume_addon','checkout_pending','pending','cs_test_2','report-2');
    `);
    const migration = readFileSync(`${process.cwd()}/migrations/0017_checkout_claim_ownership.sql`, 'utf8');
    expect(() => db.exec(migration)).toThrow();
    db.close();
  });

  it('ships additive claim ownership needed for stale-request fencing', () => {
    const migration = readFileSync(`${process.cwd()}/migrations/0017_checkout_claim_ownership.sql`, 'utf8');
    expect(migration).toContain('ADD COLUMN claim_token TEXT');
    expect(migration).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);
  });

  it('persists one Stripe generation and bridges a pending order even when its old response was lost', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE idempotency_keys(key TEXT PRIMARY KEY,created_at INTEGER NOT NULL,status INTEGER,response TEXT,claim_token TEXT);
      CREATE TABLE orders(id TEXT PRIMARY KEY,user_id TEXT,assessment_id TEXT,plan TEXT,status TEXT,entitlement TEXT,checkout_session_id TEXT,original_order_id TEXT);
      INSERT INTO orders VALUES('addon-1','user-1','assessment-1','report_to_resume_addon','checkout_pending','pending','cs_test_orphaned_response','report-1');
    `);
    const migration = readFileSync(`${process.cwd()}/migrations/0018_checkout_stripe_generation.sql`, 'utf8');
    db.exec(migration);
    const row = db.prepare("SELECT response,stripe_token,stripe_expires_at,stripe_original_order_id FROM idempotency_keys WHERE key='checkout:user-1:assessment-1:report_to_resume_addon:addon-current'").get() as { response: string; stripe_token: string; stripe_expires_at: number; stripe_original_order_id: string };
    expect(JSON.parse(row.response)).toEqual({
      url: null,
      checkoutSessionId: 'cs_test_orphaned_response',
      originalOrderId: 'report-1',
    });
    expect(row.stripe_token).toMatch(/^bridge-stripe-/);
    expect(row.stripe_expires_at).toBeGreaterThan(0);
    expect(row.stripe_original_order_id).toBe('report-1');
    db.close();
  });

  it('adopts a persisted order when the canonical claim already exists without a response', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE idempotency_keys(key TEXT PRIMARY KEY,created_at INTEGER NOT NULL,status INTEGER,response TEXT,claim_token TEXT);
      CREATE TABLE orders(id TEXT PRIMARY KEY,user_id TEXT,assessment_id TEXT,plan TEXT,status TEXT,entitlement TEXT,checkout_session_id TEXT,original_order_id TEXT);
      INSERT INTO idempotency_keys VALUES('checkout:user-1:assessment-1:report_to_resume_addon:addon-current',100,102,NULL,'legacy-owner');
      INSERT INTO orders VALUES('addon-1','user-1','assessment-1','report_to_resume_addon','checkout_pending','pending','cs_test_existing_order','report-1');
    `);
    const migration = readFileSync(`${process.cwd()}/migrations/0018_checkout_stripe_generation.sql`, 'utf8');
    db.exec(migration);
    const row = db.prepare("SELECT status,response,stripe_original_order_id FROM idempotency_keys WHERE key='checkout:user-1:assessment-1:report_to_resume_addon:addon-current'").get() as { status: number; response: string; stripe_original_order_id: string };
    expect(row.status).toBe(200);
    expect(JSON.parse(row.response)).toEqual({
      url: null,
      checkoutSessionId: 'cs_test_existing_order',
      originalOrderId: 'report-1',
    });
    expect(row.stripe_original_order_id).toBe('report-1');
    db.close();
  });
});
