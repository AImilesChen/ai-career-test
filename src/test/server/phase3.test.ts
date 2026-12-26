import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localTask, paidOption, purchaseAction, resultPath } from '@/lib/continuation';

const mock = vi.hoisted(() => ({ session: vi.fn(), prepare: vi.fn() }));
vi.mock('@/lib/server/session', () => ({getSession: mock.session}));
vi.mock('@/lib/server/env', () => ({ env: () => ({DB: {prepare: mock.prepare}}) }));
import { assessmentBelongsToUser } from '@/lib/server/assessments';
import { resultHistory } from '@/lib/server/result-history';
import { GET as scans } from '@/app/api/v1/workspace/resume/route';

describe('task return and checkout preview', () => {
  it.each(['https://other.invalid','//other.invalid','/\\other.invalid','/workspace/../admin','/api/v1/auth','/v1/checkout','/auth-error','/workspace\n/'])('rejects non-task destination %s', value => {
    expect(localTask(value)).toBeNull();
  });
  it('keeps only known plans and preserves a selected test', () => {
    expect(resultPath('test 1',paidOption('resume'))).toBe('/results/test%201?plan=resume');
    expect(resultPath('test 2',paidOption('report&open=1'))).toBe('/results/test%202');
    expect(localTask('/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew')).toBe('/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
  });
  it('routes to existing access, eligible upgrades and payment status', () => {
    const report = {access:'report' as const,id:'a',date:'',title:'',processing:false};
    expect(purchaseAction(report,'report')?.href).toBe('/results/a#full-report');
    expect(purchaseAction({...report,upgradeUntil:'future'},'resume')?.href).toContain('#purchase-a');
    expect(purchaseAction({...report,processing:true},'resume')?.label).toBe('Check order status');
    expect(purchaseAction({...report,access:'free'},'resume')).toBeNull();
  });
});

describe('private history on a shared device', () => {
  let db: DatabaseSync;
  const request = new Request('http://localhost/api/v1/workspace/resume');
  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    mock.prepare.mockImplementation((query:string) => ({bind:(...values: SQLInputValue[]) => ({
      all: () => ({results:db.prepare(query).all(...values)}), first: () => db.prepare(query).get(...values),
    })}));
    db.exec(`
      CREATE TABLE assessments(id,created_at,matches,strongest,session_id,user_id,answers,result_json);
      CREATE TABLE orders(id,user_id,assessment_id,plan,status,entitlement,fulfilled_at,original_order_id);
      CREATE TABLE coach_ledgers(assessment_id,user_id,status,used_count,reserved_count);
      INSERT INTO assessments(id,created_at,matches,strongest,session_id,user_id,answers) VALUES ('a','4','["Analyst"]','skills','s','u','private'),('b','3','["Teacher"]','skills','s','u','private'),
        ('c','1','[]','','s','u','deleted'),('d','2','["Engineer"]','skills','s',null,'private'),('e','5','["Coach"]','skills','s','other','private');
      INSERT INTO orders VALUES ('p','u','a','report','fulfilled','active',datetime('now'),null),
        ('q','u','a','report_to_resume_addon','fulfilled','active',datetime('now'),'p'),
        ('r','other','b','report','fulfilled','active',datetime('now'),null);
      INSERT INTO coach_ledgers VALUES ('a','u','active',2,1);
      CREATE TABLE resume_usage_ledger(subject_key, anonymous_scans_used,entitlement_status,access_hold,scan_cap,ats_scans_used,tailor_cap,tailoring_used);
      CREATE TABLE analyses(id,owner_user_id,status,created_at,delete_at,requires_pack);
      CREATE TABLE versions(id,analysis_id,status,updated_at);
      INSERT INTO resume_usage_ledger VALUES ('user:u',1,'active',0,14,4,3,2);
      INSERT INTO analyses VALUES ('scan','u','scan_ready','1','2099',1),('other','x','scan_ready','2','2099',0),
        ('old','u','scan_ready','3','2000',0),('deleted','u','delete_queued','4','2099',0);
      INSERT INTO versions VALUES ('v1','scan','version_ready','1'),('v2','scan','revoked','2');
    `);
    mock.session.mockResolvedValue({id:'s',userId:'u'});
  });
  afterEach(() => db.close());

  it('checks only the current result, matching anonymous orders by both session and assessment', async () => {
    db.exec("ALTER TABLE orders ADD COLUMN session_id; INSERT INTO orders (id,user_id,session_id,assessment_id,plan,status,entitlement) VALUES ('guest',null,'other','d','report','fulfilled','active')");
    expect(await resultHistory({id:'elsewhere'},'d')).toEqual([]);
    expect((await resultHistory({id:'s'},'d'))[0].access).toBe('free');
    db.exec("UPDATE orders SET session_id='s' WHERE id='guest'");
    expect((await resultHistory({id:'s'},'d'))[0].access).toBe('report');
    db.exec("UPDATE orders SET entitlement='revoked' WHERE id='guest'");
    expect((await resultHistory({id:'s'},'d'))[0].access).toBe('free');
    expect((await resultHistory({id:'s',userId:'u'},'b'))[0].access).toBe('free');
    expect((await resultHistory({id:'s',userId:'u'},'a'))[0].access).toBe('resume');
    expect(await resultHistory({id:'s',userId:'other'},'a')).toEqual([]);
  });
  it('includes free results and deduplicates upgrade orders without disclosing answers', async () => {
    const rows = await resultHistory({id:'s',userId:'u'});
    expect(rows.map(r=>r.id)).toEqual(['a','b']);
    expect(rows[0]).toMatchObject({access:'resume',coachRemaining:2,title:'Analyst'});
    expect(rows[1].access).toBe('free');
    expect(JSON.stringify(rows)).not.toContain('private');
  });
  it('keeps purchase history but refuses checkout on a cleared result', async () => {
    expect(await assessmentBelongsToUser('c','u')).toBe(true);
    expect(await assessmentBelongsToUser('c','u',true)).toBe(false);
    expect(await assessmentBelongsToUser('b','u',true)).toBe(true);
    expect(await assessmentBelongsToUser('b','other',true)).toBe(false);
  });
  it('separates anonymous and signed-in subjects', async () => {
    expect((await resultHistory({id:'s'})).map(r=>r.id)).toEqual(['d']);
    expect(await resultHistory({id:'elsewhere'})).toEqual([]);
  });
  it('does not let a refunded base order grant an upgrade', async () => {
    db.exec("UPDATE orders SET status='refunded' WHERE id='p'");
    expect((await resultHistory({id:'s',userId:'u'}))[0].access).toBe('free');
  });
  it('returns the last usable version and correct dynamic credits', async () => {
    const response = await scans(request);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toMatchObject({paid:true,remaining:10,edits:1,scans:[{id:'scan',version:'v1'}]});
  });
  it('keeps access but does not label an unranked example as the selected career',async()=>{
    db.prepare("UPDATE assessments SET result_json=? WHERE id='a'").run('{"responseQuality":"limited"}');
    expect((await resultHistory({id:'s',userId:'u'}))[0]).toMatchObject({title:'Career exploration',access:'resume',coachRemaining:2});
  });
  it('hides private scans during an entitlement review', async () => {
    db.exec('UPDATE resume_usage_ledger SET access_hold=1');
    expect(await (await scans(request)).json()).toMatchObject({review:true,paid:false,scans:[]});
  });
  it('does not list scans to unauthenticated sessions', async () => {
    mock.session.mockResolvedValue(null);
    expect(await (await scans(request)).json()).toEqual({paid:false,free:true,scans:[]});
  });
});
