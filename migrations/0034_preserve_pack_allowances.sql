-- One immutable grant per order. Existing accounts start with exactly their
-- current used and remaining counts, even when multiple old orders shared them.
-- Legacy allocations cannot be attributed retrospectively to individual orders.
ALTER TABLE resume_usage_ledger ADD COLUMN scan_cap INTEGER NOT NULL DEFAULT 4;
ALTER TABLE resume_usage_ledger ADD COLUMN tailor_cap INTEGER NOT NULL DEFAULT 3;
ALTER TABLE resume_usage_ledger ADD COLUMN export_cap INTEGER NOT NULL DEFAULT 5;
ALTER TABLE resume_usage_ledger ADD COLUMN access_hold INTEGER NOT NULL DEFAULT 0 CHECK(access_hold IN (0,1));

-- Preserve the actual production upper limit, including manual top-ups.
UPDATE resume_usage_ledger SET scan_cap=ats_scans_limit;

CREATE TABLE resume_credit_lots (
  id INTEGER PRIMARY KEY, subject_key TEXT NOT NULL, grant_id TEXT NOT NULL UNIQUE,
  scans INTEGER NOT NULL, tailoring INTEGER NOT NULL, exports INTEGER NOT NULL,
  closed INTEGER NOT NULL DEFAULT 0,
  scan_capacity INTEGER NOT NULL DEFAULT 4
);
CREATE INDEX resume_credit_open ON resume_credit_lots(subject_key,closed,id);
CREATE TABLE resume_credit_owners (
  order_id TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES resume_credit_lots(grant_id),
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX resume_credit_family ON resume_credit_owners(grant_id,active);

CREATE VIEW resume_current_pack_orders AS
SELECT o.id,COALESCE('user:'||o.user_id,'session:'||o.session_id) AS subject_key
FROM orders o
JOIN assessments a ON a.id=o.assessment_id
LEFT JOIN orders base ON base.id=o.original_order_id
WHERE o.entitlement='active' AND o.status IN ('paid','fulfilled')
  AND (o.user_id IS NOT NULL AND a.user_id=o.user_id
    OR o.user_id IS NULL AND o.session_id IS NOT NULL AND a.session_id=o.session_id AND a.user_id IS NULL)
  AND (o.plan='resume' OR (o.plan='report_to_resume_addon'
    AND base.plan='report' AND base.user_id=o.user_id AND base.assessment_id=o.assessment_id
    AND base.status='fulfilled' AND base.entitlement='active'));

-- Keep historical evidence on both sides of an entitlement mismatch. Neither
-- grant an unverified balance nor repair a previously revoked ledger here.
UPDATE resume_usage_ledger
SET access_hold=1
WHERE (entitlement_status='active') <> EXISTS (
  SELECT 1 FROM resume_current_pack_orders p WHERE p.subject_key=resume_usage_ledger.subject_key
);

INSERT INTO resume_credit_lots(subject_key,grant_id,scans,tailoring,exports,scan_capacity)
SELECT subject_key,'legacy:'||subject_key,MAX(0,scan_cap-ats_scans_used),
  MAX(0,tailor_cap-tailoring_used),MAX(0,export_cap-exports_used),scan_cap
FROM resume_usage_ledger WHERE entitlement_status='active' AND access_hold=0;
INSERT INTO resume_credit_owners(order_id,grant_id)
SELECT p.id,l.grant_id FROM resume_current_pack_orders p JOIN resume_credit_lots l
  ON l.subject_key=p.subject_key;

-- Only replace the grant trigger. No retroactive order transitions.
DROP TRIGGER resume_pack_fresh_allowance_on_activation;

CREATE TRIGGER resume_pack_fresh_allowance_on_activation AFTER UPDATE OF entitlement ON orders
WHEN OLD.entitlement <> 'active' AND NEW.entitlement='active'
  AND EXISTS (SELECT 1 FROM resume_current_pack_orders p WHERE p.id=NEW.id)
BEGIN
  INSERT OR IGNORE INTO resume_allowance_grant_history(order_id,subject_key,granted_at)
  VALUES (NEW.id,COALESCE('user:'||NEW.user_id, 'session:'||NEW.session_id),NEW.updated_at);
END;

CREATE TRIGGER resume_record_new_grant AFTER INSERT ON resume_allowance_grant_history
BEGIN
  INSERT INTO resume_credit_lots(subject_key,grant_id,scans,tailoring,exports)
    VALUES(NEW.subject_key,'order:'||NEW.order_id,4,3,5);
  INSERT INTO resume_credit_owners(order_id,grant_id) VALUES(NEW.order_id,'order:'||NEW.order_id);
  INSERT INTO resume_usage_ledger(subject_key,updated_at,entitlement_status,allowance_order_id)
    VALUES(NEW.subject_key,NEW.granted_at,'active',NEW.order_id)
    ON CONFLICT(subject_key) DO UPDATE SET
      scan_cap=IIF(entitlement_status='active' AND access_hold=0,scan_cap,ats_scans_used)+4,
      tailor_cap=IIF(entitlement_status='active' AND access_hold=0,tailor_cap,tailoring_used)+3,
      export_cap=IIF(entitlement_status='active' AND access_hold=0,export_cap,exports_used)+5,
      entitlement_status='active',access_hold=0,updated_at=NEW.granted_at,allowance_order_id=NEW.order_id;
END;

-- A refunded order takes back only its own unspent quota. For a pre-migration
-- pool, preserve the recorded balance until its last eligible owner is revoked.
CREATE TRIGGER resume_close_grant AFTER UPDATE OF entitlement ON orders
WHEN OLD.entitlement='active' AND NEW.entitlement<>'active' AND OLD.plan IN ('resume','report_to_resume_addon')
BEGIN
  UPDATE resume_credit_owners SET active=0 WHERE order_id=OLD.id AND active=1;
  UPDATE resume_credit_lots SET closed=1
    WHERE grant_id=(SELECT grant_id FROM resume_credit_owners WHERE order_id=OLD.id)
    AND closed=0 AND NOT EXISTS(SELECT 1 FROM resume_credit_owners c WHERE c.grant_id=resume_credit_lots.grant_id AND active=1);
END;
CREATE TRIGGER resume_remove_unused AFTER UPDATE OF closed ON resume_credit_lots
WHEN OLD.closed=0 AND NEW.closed=1
BEGIN
  UPDATE resume_usage_ledger SET
    scan_cap=MAX(ats_scans_used,scan_cap-OLD.scans),
    tailor_cap=MAX(tailoring_used,tailor_cap-OLD.tailoring),
    export_cap=MAX(exports_used,export_cap-OLD.exports),
    entitlement_status=IIF(EXISTS(SELECT 1 FROM resume_credit_lots WHERE subject_key=OLD.subject_key AND closed=0), 'active', 'revoked')
    WHERE subject_key=OLD.subject_key;
END;

-- Reserve oldest credits first. A failed operation compensates the newest
-- matching spent unit in the active pool. The D1 statement remains atomic.
CREATE TRIGGER spend_scans AFTER UPDATE OF ats_scans_used ON resume_usage_ledger
WHEN NEW.ats_scans_used>OLD.ats_scans_used AND NEW.entitlement_status='active'
BEGIN
  SELECT RAISE(ABORT,'invalid_quota_debit') WHERE NEW.ats_scans_used>NEW.scan_cap OR NEW.ats_scans_used<>OLD.ats_scans_used+1;
  UPDATE resume_credit_lots SET scans=scans-1 WHERE id=(
    SELECT id FROM resume_credit_lots WHERE subject_key=NEW.subject_key AND closed=0 AND scans>0 ORDER BY id LIMIT 1);
  SELECT RAISE(ABORT,'missing_quota_source') WHERE changes()<>1;
END;
CREATE TRIGGER restore_scans AFTER UPDATE OF ats_scans_used ON resume_usage_ledger
WHEN NEW.ats_scans_used=OLD.ats_scans_used-1
BEGIN
  UPDATE resume_credit_lots SET scans=scans+1 WHERE id=(
    SELECT id FROM resume_credit_lots WHERE subject_key=NEW.subject_key AND closed=0 AND scans<scan_capacity ORDER BY id DESC LIMIT 1);
  UPDATE resume_usage_ledger SET scan_cap=scan_cap-1 WHERE changes()=0 AND subject_key=NEW.subject_key AND scan_cap>0;
END;

CREATE TRIGGER spend_tailoring AFTER UPDATE OF tailoring_used ON resume_usage_ledger
WHEN NEW.tailoring_used>OLD.tailoring_used AND NEW.entitlement_status='active'
BEGIN
  SELECT RAISE(ABORT,'invalid_quota_debit') WHERE NEW.tailoring_used>NEW.tailor_cap OR NEW.tailoring_used<>OLD.tailoring_used+1;
  UPDATE resume_credit_lots SET tailoring=tailoring-1 WHERE id=(
    SELECT id FROM resume_credit_lots WHERE subject_key=NEW.subject_key AND closed=0 AND tailoring>0 ORDER BY id LIMIT 1);
  SELECT RAISE(ABORT,'missing_quota_source') WHERE changes()<>1;
END;
CREATE TRIGGER restore_tailoring AFTER UPDATE OF tailoring_used ON resume_usage_ledger
WHEN NEW.tailoring_used=OLD.tailoring_used-1
BEGIN
  UPDATE resume_credit_lots SET tailoring=tailoring+1 WHERE id=(
    SELECT id FROM resume_credit_lots WHERE subject_key=NEW.subject_key AND closed=0 AND tailoring<3 ORDER BY id DESC LIMIT 1);
  UPDATE resume_usage_ledger SET tailor_cap=tailor_cap-1 WHERE changes()=0 AND subject_key=NEW.subject_key AND tailor_cap>0;
END;

CREATE TRIGGER spend_exports AFTER UPDATE OF exports_used ON resume_usage_ledger
WHEN NEW.exports_used>OLD.exports_used AND NEW.entitlement_status='active'
BEGIN
  SELECT RAISE(ABORT,'invalid_quota_debit') WHERE NEW.exports_used>NEW.export_cap OR NEW.exports_used<>OLD.exports_used+1;
  UPDATE resume_credit_lots SET exports=exports-1 WHERE id=(
    SELECT id FROM resume_credit_lots WHERE subject_key=NEW.subject_key AND closed=0 AND exports>0 ORDER BY id LIMIT 1);
  SELECT RAISE(ABORT,'missing_quota_source') WHERE changes()<>1;
END;
CREATE TRIGGER restore_exports AFTER UPDATE OF exports_used ON resume_usage_ledger
WHEN NEW.exports_used=OLD.exports_used-1
BEGIN
  UPDATE resume_credit_lots SET exports=exports+1 WHERE id=(
    SELECT id FROM resume_credit_lots WHERE subject_key=NEW.subject_key AND closed=0 AND exports<5 ORDER BY id DESC LIMIT 1);
  UPDATE resume_usage_ledger SET export_cap=export_cap-1 WHERE changes()=0 AND subject_key=NEW.subject_key AND export_cap>0;
END;

-- Older anonymous purchases can be claimed at sign-in. Move the remaining
-- pool once, even when several legacy orders share the original subject.
CREATE TRIGGER resume_move_claimed_allowances AFTER UPDATE OF user_id ON orders
WHEN OLD.user_id IS NULL AND NEW.user_id IS NOT NULL AND OLD.session_id IS NOT NULL
  AND OLD.plan='resume' AND NEW.entitlement='active'
  AND EXISTS (SELECT 1 FROM resume_current_pack_orders p WHERE p.id=NEW.id)
  AND EXISTS (SELECT 1 FROM resume_credit_lots WHERE subject_key='session:'||OLD.session_id AND closed=0)
BEGIN
  INSERT INTO resume_usage_ledger(subject_key,updated_at,entitlement_status,allowance_order_id,
    ats_scans_used,tailoring_used,exports_used,scan_cap,tailor_cap,export_cap)
    SELECT 'user:'||NEW.user_id,NEW.updated_at,'active',NEW.id,
      ats_scans_used,tailoring_used,exports_used,scan_cap,tailor_cap,export_cap
    FROM resume_usage_ledger WHERE subject_key='session:'||OLD.session_id AND entitlement_status='active' AND access_hold=0
    ON CONFLICT(subject_key) DO UPDATE SET
      scan_cap=IIF(entitlement_status='active' AND access_hold=0,scan_cap,ats_scans_used)+excluded.scan_cap-excluded.ats_scans_used,
      tailor_cap=IIF(entitlement_status='active' AND access_hold=0,tailor_cap,tailoring_used)+excluded.tailor_cap-excluded.tailoring_used,
      export_cap=IIF(entitlement_status='active' AND access_hold=0,export_cap,exports_used)+excluded.export_cap-excluded.exports_used,
      entitlement_status='active',access_hold=0,updated_at=NEW.updated_at,allowance_order_id=NEW.id;
  UPDATE resume_credit_lots SET subject_key='user:'||NEW.user_id
    WHERE subject_key='session:'||OLD.session_id AND closed=0;
END;
