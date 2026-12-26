-- Local sandbox feature. Never change an existing order, credit lot or balance.
CREATE TABLE career_checkout (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL, scan_id TEXT, price TEXT NOT NULL,
  created INTEGER NOT NULL, checkout_id TEXT UNIQUE, subscription TEXT UNIQUE,
  customer TEXT, state TEXT NOT NULL DEFAULT 'pending', event_at INTEGER NOT NULL DEFAULT 0,
  cancel_at_end INTEGER NOT NULL DEFAULT 0, ended INTEGER, upgrade_order TEXT
);
CREATE UNIQUE INDEX career_one_subscription ON career_checkout(user_id)
  WHERE state NOT IN ('ended','expired');
CREATE TABLE career_period (
  invoice TEXT PRIMARY KEY, subscription TEXT NOT NULL REFERENCES career_checkout(subscription),
  start_at INTEGER NOT NULL, end_at INTEGER NOT NULL CHECK(end_at>start_at),
  paid INTEGER NOT NULL CHECK(paid IN (1999,1000)), payment_ref TEXT UNIQUE,
  UNIQUE(subscription,start_at)
);
CREATE TABLE career_holds (payment_ref TEXT PRIMARY KEY, reason TEXT NOT NULL);
CREATE TABLE career_benefits (
  user_id TEXT PRIMARY KEY, invoice TEXT NOT NULL REFERENCES career_period(invoice),
  assessment TEXT NOT NULL UNIQUE, report_order TEXT UNIQUE, claimed_at INTEGER NOT NULL
);
CREATE VIEW career_active AS
SELECT c.user_id,c.subscription,c.customer,c.cancel_at_end,c.state,p.*,
 'pro:'||p.invoice AS ledger FROM career_checkout c JOIN career_period p USING(subscription)
WHERE c.state IN ('active','past_due','ended') AND (c.ended IS NULL OR c.ended>unixepoch())
 AND p.start_at<=unixepoch() AND p.end_at>unixepoch()
 AND NOT EXISTS (SELECT 1 FROM career_holds h WHERE h.payment_ref=p.payment_ref)
 AND NOT EXISTS (SELECT 1 FROM career_period newer WHERE newer.subscription=p.subscription
 AND newer.start_at<=unixepoch() AND newer.start_at>p.start_at);
CREATE TRIGGER career_grant AFTER INSERT ON career_period BEGIN
 INSERT INTO resume_usage_ledger(subject_key,updated_at,entitlement_status,scan_cap,tailor_cap,export_cap)
 VALUES ('pro:'||NEW.invoice,datetime('now'),'active',60,20,2147483647);
 INSERT INTO resume_credit_lots(subject_key,grant_id,scans,tailoring,exports,scan_capacity)
 VALUES('pro:'||NEW.invoice,'pro:'||NEW.invoice,60,20,2147483647,60);
END;
CREATE TRIGGER career_expiry_guard BEFORE UPDATE ON resume_usage_ledger
 WHEN NEW.subject_key LIKE 'pro:%' AND (NEW.ats_scans_used>OLD.ats_scans_used
 OR NEW.tailoring_used>OLD.tailoring_used OR NEW.exports_used>OLD.exports_used)
 AND NOT EXISTS(SELECT 1 FROM career_active WHERE ledger=NEW.subject_key)
 BEGIN SELECT RAISE(ABORT,'career_period_closed'); END;

-- Free account allowances are stored separately for each UTC calendar month.
CREATE TABLE career_free_month (ledger TEXT PRIMARY KEY, user_id TEXT NOT NULL);
CREATE TRIGGER career_month_open AFTER INSERT ON career_free_month BEGIN
 INSERT INTO resume_usage_ledger(subject_key,updated_at,entitlement_status,scan_cap,tailor_cap,export_cap)
 VALUES(NEW.ledger,datetime('now'),'active',5,0,0);
 INSERT INTO resume_credit_lots(subject_key,grant_id,scans,tailoring,exports,scan_capacity)
 VALUES(NEW.ledger,NEW.ledger,5,0,0,5);
END;
CREATE TABLE career_rechecks (
 result_id TEXT PRIMARY KEY, original TEXT NOT NULL, created INTEGER NOT NULL,
 previous_score INTEGER, version_id TEXT, content_hash TEXT, UNIQUE(version_id,content_hash)
);
CREATE INDEX career_recheck_original ON career_rechecks(original);
CREATE TABLE career_guest_debits (session_id TEXT PRIMARY KEY,user_id TEXT NOT NULL);
CREATE TRIGGER career_guest_claim AFTER UPDATE OF owner_user_id ON analyses
 WHEN OLD.owner_user_id IS NULL AND NEW.owner_user_id IS NOT NULL AND NEW.requires_pack=0
 AND substr(NEW.created_at,1,7)=strftime('%Y-%m','now')
 AND NOT EXISTS(SELECT 1 FROM career_rechecks WHERE result_id=NEW.id)
 AND NOT EXISTS(SELECT 1 FROM career_guest_debits WHERE session_id=NEW.owner_session_id)
 BEGIN
 INSERT INTO career_guest_debits VALUES(NEW.owner_session_id,NEW.owner_user_id);
 INSERT OR IGNORE INTO career_free_month VALUES('free:'||strftime('%Y-%m','now')||':'||NEW.owner_user_id,NEW.owner_user_id);
 UPDATE resume_usage_ledger SET ats_scans_used=ats_scans_used+1
 WHERE subject_key='free:'||strftime('%Y-%m','now')||':'||NEW.owner_user_id AND ats_scans_used<5;
END;

-- A zero-value internal redemption, never a paid Stripe payment or a legacy Pack.
CREATE TRIGGER career_welcome AFTER INSERT ON career_benefits
WHEN substr(NEW.report_order,1,9)='included_'
BEGIN
 INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at,fulfilled_at)
 VALUES(NEW.report_order,'grant:'||NEW.invoice,'report',NEW.user_id,NEW.assessment,0,'usd','fulfilled','active',strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
 INSERT INTO report_jobs(id,assessment_id,order_id,status,message,created_at,updated_at)
 VALUES('job_'||NEW.report_order,NEW.assessment,NEW.report_order,'queued','Sandbox: generation disabled',datetime('now'),datetime('now'));
END;
CREATE UNIQUE INDEX career_discount_once ON career_checkout(upgrade_order) WHERE upgrade_order IS NOT NULL AND state<>'expired';
CREATE TRIGGER career_upgrade AFTER INSERT ON career_period WHEN NEW.paid=1000 BEGIN
 INSERT INTO career_benefits(user_id,invoice,assessment,report_order,claimed_at)
 SELECT c.user_id,NEW.invoice,o.assessment_id,o.id,unixepoch() FROM career_checkout c JOIN orders o ON o.id=c.upgrade_order AND o.user_id=c.user_id
 WHERE c.subscription=NEW.subscription AND o.entitlement='active' AND o.amount=999 AND o.plan='report';
 SELECT RAISE(ABORT,'invalid_report_credit') WHERE changes()<>1;
END;
CREATE TRIGGER career_hold_grant AFTER INSERT ON career_holds BEGIN
 UPDATE orders SET entitlement='revoked' WHERE id IN (SELECT b.report_order FROM career_benefits b JOIN career_period p USING(invoice)
 WHERE p.payment_ref=NEW.payment_ref AND substr(b.report_order,1,9)='included_');
END;
CREATE TABLE career_coach_cycles(user_id TEXT, invoice TEXT PRIMARY KEY, previous_used INTEGER, opened INTEGER NOT NULL);
-- On renewal save the one-time remainder so it can be restored after Pro.
CREATE TABLE career_coach_saved(user_id TEXT PRIMARY KEY, assessment TEXT NOT NULL, used INTEGER NOT NULL);
CREATE TRIGGER career_restore_coach BEFORE DELETE ON career_coach_saved BEGIN
 UPDATE coach_ledgers SET used_count=OLD.used,updated_at=datetime('now')
 WHERE user_id=OLD.user_id AND assessment_id=OLD.assessment AND reserved_count=0;
END;
CREATE TRIGGER career_rotate_coach AFTER INSERT ON career_coach_cycles BEGIN
 INSERT OR IGNORE INTO career_coach_saved SELECT NEW.user_id,assessment,NEW.previous_used
 FROM career_benefits WHERE user_id=NEW.user_id AND substr(report_order,1,9)<>'included_' AND invoice<>NEW.invoice;
 UPDATE coach_ledgers SET used_count=0,updated_at=datetime('now') WHERE user_id=NEW.user_id AND reserved_count=0
 AND assessment_id IN (SELECT assessment FROM career_benefits WHERE user_id=NEW.user_id AND invoice<>NEW.invoice);
END;
