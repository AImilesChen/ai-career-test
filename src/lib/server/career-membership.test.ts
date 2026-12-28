// @vitest-environment node
import { DatabaseSync,type SQLInputValue } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import { it,expect,vi,afterEach,beforeEach } from 'vitest';
import type Stripe from 'stripe';
import { createResumeApiClient } from '../resume-api';
import { PATCH as attachJob } from '@/app/v1/resume/scans/[id]/route';
import {getStripeClient,handleStripeWebhook} from './stripe';
import { env } from './env';
import { getSession } from './session';
import { rescanVersion, createScan, getScan, addJobDescription,claimAnonymousResumeResources,tailor } from './resume';
import { getCoachState } from './coach';
import { GET as workspaceAccess } from '@/app/api/v1/workspace/access/route';
import { membership,phaseThree } from './career-access';
import { settlePeriod,site,proEvent,syncSubscription,checkout } from './career-billing';
import { GET as access } from '@/app/api/v1/workspace/resume/route';
import { POST as change } from '@/app/api/v1/membership/route';
vi.mock('./env',()=>({env:vi.fn()}));
import {getCoverLetterProject} from './journey-cover-letter';
import {cleanupResumeBuilderData} from '../../../worker-jobs';
import * as polish from './resume-polish';
import * as writer from './builder-generation';
import { comparison } from '../builder-improvement';
import { GET as builderRead, POST as builderWrite } from '@/app/api/v1/resume-builder/route';
import { empty } from '../builder-model';
vi.mock('./session',async(importOriginal)=>{const sessionReader=vi.fn();return {...await importOriginal<typeof import('./session')>(),getSession:sessionReader,requireSession:sessionReader}});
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
  migrate(35,35);
  sql.exec(`UPDATE sessions SET expires_at=unixepoch()+3600;
    UPDATE assessments SET matches='[{"title":"Analyst"}]';
    INSERT INTO resume_documents(id,owner_session_id,owner_user_id,r2_key,original_name,declared_mime,size_bytes,sha256,status,parsed_text,delete_at,created_at,updated_at)
    VALUES('doc','s','u','example','example.docx','docx',200,'abc','parsed','Skills
SQL, Excel
Experience
- Cut costs by 40%
Education
BSc',datetime('now','+30 days'),datetime('now'),datetime('now'));`);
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
  vi.mocked(env).mockReturnValue({ DB: db,CAREER_PRO_SANDBOX:'1',STRIPE_MODE:'test',STRIPE_TEST_PRICE_PRO:'price_test', BASE_URL:'http://localhost', STRIPE_TEST_SECRET_KEY:'sk_test_fake',STRIPE_TEST_WEBHOOK_SECRET:'whsec_fake' } as never);
  return db;
}

const session=(userId:string|null='u',id='s')=>vi.mocked(getSession).mockResolvedValue({userId,id} as never);
function req(data:object={},key=crypto.randomUUID() as string){
  return new Request('http://localhost/v1/test',{method:'POST',headers:{origin:'http://localhost','Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(data)});
}
const readAccess=async()=>(await access(req())).json();
const scan=(fields:object={},k?:string)=>createScan(req({documentId:'doc',...fields},k));
// A new document and genuinely different text for each chargeable revision.
function revised(original:unknown, extra='- Built a dashboard in Excel.'){
 const id=crypto.randomUUID();
 sql.prepare(`INSERT INTO resume_documents(id,owner_session_id,owner_user_id,r2_key,original_name,declared_mime,size_bytes,sha256,status,parsed_text,delete_at,created_at,updated_at)
   SELECT ?,owner_session_id,owner_user_id,?,original_name,declared_mime,size_bytes,?,status,parsed_text||char(10)||?,delete_at,created_at,updated_at FROM resume_documents WHERE id='doc'`).run(id,id,id,extra);
 return scan({documentId:id,recheckOf:original});
}
const activePrice={id:'price_test',livemode:false,currency:'usd',unit_amount:1999,type:'recurring',active:true,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}};
const ts=Math.floor(Date.now()/1000);
const sub={id:'sub_xyz',cancel_at_period_end:false,livemode:false,status:'active',customer:'cus_test',metadata:{site,token:'abc'},items:{data:[{quantity:1,price:activePrice}]}} as unknown as Stripe.Subscription;
function invoice(id='in_first',start=ts-20){
 return {id,amount_paid:1999,amount_due:1999,amount_remaining:0,parent:{subscription_details:{subscription:sub.id}},customer:sub.customer,livemode:false,status:'paid',currency:'usd',billing_reason:id==='in_first'?'subscription_create':'subscription_cycle',lines:{has_more:false,data:[{amount:1999,quantity:1,pricing:{price_details:{price:activePrice.id}},period:{start,end:start+2592000}}]}} as unknown as Stripe.Invoice;
}
function pending(){
 sql.exec("INSERT INTO career_checkout(token,user_id,price,created) VALUES('abc','u','price_test',unixepoch())");
}
beforeEach(()=>{fixture(false,true);session(); vi.stubGlobal('fetch',vi.fn(()=>{throw Error('external traffic disabled')}))});
afterEach(()=>vi.unstubAllGlobals());
function heldLegacyPack(status: 'active'|'revoked') {
 sql.prepare(`INSERT INTO resume_usage_ledger(subject_key,updated_at,entitlement_status,scan_cap,tailor_cap,export_cap,access_hold)
 VALUES('user:u',datetime('now'),?,4,3,5,1)`).run(status);
 return ()=>sql.prepare("SELECT * FROM resume_usage_ledger WHERE subject_key='user:u'").get();
}
it.each(['active','revoked'] as const)('keeps a held %s pack separate from the existing monthly allowance',async status=>{
 const legacy=heldLegacyPack(status);
 const before=legacy();
 expect(await readAccess()).toMatchObject({signedIn:true,review:false,paid:false,free:true,unlimited:true});
 const first=await scan();
 expect(await readAccess()).toMatchObject({review:false,paid:false,unlimited:true,scans:[{id:first.id}]});
 await addJobDescription(req({jobDescription:'Required: SQL, Python, Excel.'}),String(first.id));
 await expect(tailor(req(),String(first.id))).rejects.toMatchObject({status:403,code:'entitlement_revoked'});
 for(let i=0;i<4;i++) await scan();
 expect((await scan()).id).toBeTruthy();
 expect(await readAccess()).toMatchObject({review:false,unlimited:true,paid:false,free:true});
 expect(legacy()).toEqual(before);
 expect(fetch).not.toHaveBeenCalled();
});
it('selects an independent Pro period over a held pack, then keeps free checking available',async()=>{
 await scan();
 const legacy=heldLegacyPack('active');
 const before=legacy();
 pending();await settlePeriod(sub,invoice(),'pi_separate');
 expect(await readAccess()).toMatchObject({member:true,review:false,paid:true,unlimited:true});
 await scan();
 expect(sql.prepare("SELECT ats_scans_used FROM resume_usage_ledger WHERE subject_key='pro:in_first'").get()?.ats_scans_used).toBe(0);
 await syncSubscription({...sub,status:'canceled',ended_at:ts});
 expect(await readAccess()).toMatchObject({member:false,review:false,paid:false,unlimited:true});
 expect(legacy()).toEqual(before);
 expect(fetch).not.toHaveBeenCalled();
});
it('separates a held monthly balance from basic scans and denies paid use',async()=>{
 const month='free:'+new Date().toISOString().slice(0,7)+':u';
 sql.prepare("INSERT INTO career_free_month VALUES(?,'u')").run(month);
 sql.prepare("UPDATE resume_usage_ledger SET access_hold=1 WHERE subject_key=?").run(month);
 expect(await readAccess()).toMatchObject({review:true,unlimited:true,paid:false});
 const first=await scan({jobDescription:'Required: SQL'});
 await expect(tailor(req(),String(first.id))).rejects.toMatchObject({status:403});
 expect(sql.prepare('SELECT ats_scans_used,access_hold FROM resume_usage_ledger WHERE subject_key=?').get(month)).toEqual({ats_scans_used:0,access_hold:1});
 expect(fetch).not.toHaveBeenCalled();
});
it('permits repeated guest scans and revisions without creating credit reservations',async()=>{
 sql.exec("UPDATE sessions SET user_id=NULL;UPDATE resume_documents SET owner_user_id=NULL");
 session(null);
 const first=await scan();
 await scan();await scan();
 for (const line of ['One','Two','Three']) await revised(first.id,line);
 expect((await readAccess()).scans).toHaveLength(6);
 await claimAnonymousResumeResources((await getSession(req()))!,'u');
 session();
 expect((await readAccess()).scans).toHaveLength(6);
 expect((await scan()).id).toBeTruthy();
 expect(sql.prepare("SELECT COUNT(*) n FROM resume_idempotency_keys WHERE status IN (102,103)").get()?.n).toBe(0);
 expect(sql.prepare("SELECT COUNT(*) n FROM resume_usage_ledger WHERE subject_key NOT LIKE 'free:%' AND (anonymous_scans_used>0 OR ats_scans_used>0)").get()?.n).toBe(0);
 expect(fetch).not.toHaveBeenCalled();
});
it('throttles bursts only and accepts the next request after the window without payment',async()=>{
 const first=await scan({},'first-request');
 for(let i=1;i<20;i++) await scan();
 await expect(scan()).rejects.toMatchObject({status:429,code:'rate_limited'});
 expect((await scan({},'first-request')).id).toBe(first.id);
 sql.exec("UPDATE analyses SET created_at='2020-01-01'");
 expect((await scan()).id).toBeTruthy();
 expect((await readAccess()).scans).toHaveLength(21);
 expect(fetch).not.toHaveBeenCalled();
});
it('unlimited free scans, idempotent replay and first job attachment without generation',async()=>{
 const first=await scan({},'same-key-1');
 expect((await scan({},'same-key-1')).id).toBe(first.id);
 await addJobDescription(req({jobDescription:'Data analyst. Required: SQL, Python, Excel.'}),String(first.id));
 expect((await getScan(req(),String(first.id))).status).toBe('jd_mapped_result');
 await expect(addJobDescription(req({jobDescription:'Other role'}),String(first.id))).rejects.toMatchObject({status:403});
 await expect(tailor(req(),String(first.id))).rejects.toMatchObject({status:403});
 for(let n=0;n<4;n++)await scan();
 expect((await scan()).id).toBeTruthy();
 expect(await readAccess()).toMatchObject({unlimited:true,paid:false,free:true});
 const next=await revised(first.id);
 expect(next.status).toBe('jd_mapped_result');
 await expect(scan({recheckOf:next.id})).rejects.toMatchObject({code:'recheck_unavailable'});
 expect((await revised(first.id,'Third example')).id).toBeTruthy();
 expect((await readAccess()).unlimited).toBe(true);
 expect(fetch).not.toHaveBeenCalled();
});
it('restores guest history only to the owner, then merges one scan on login',async()=>{
 sql.exec("UPDATE sessions SET user_id=NULL;UPDATE resume_documents SET owner_user_id=NULL");
 session(null);
 const original=await scan();
 expect((await readAccess()).scans[0].id).toBe(original.id);
 session(null,'another');expect((await readAccess()).scans).toHaveLength(0);
 await expect(getScan(req(),String(original.id))).rejects.toMatchObject({status:403});
 session(null);await addJobDescription(req({jobDescription:'Requirements: SQL'}),String(original.id));
 await claimAnonymousResumeResources((await getSession(req()))!,'u');
 session();expect(await readAccess()).toMatchObject({unlimited:true,scans:[{id:original.id}]});
});
it('restores an authorized guest original after a recheck without exposing another session or revoked source',async()=>{
 sql.exec("UPDATE sessions SET user_id=NULL;UPDATE resume_documents SET owner_user_id=NULL");
 session(null);
 const first=await scan();
 const parent={id:first.id,fileName:'example.docx',child:false,canCompare:true,canRecheck:true};
 expect((await readAccess()).scans).toEqual([expect.objectContaining(parent)]);
 const revision=await revised(first.id);
 const read=async()=> (await readAccess()).scans;
 expect(await read()).toEqual(expect.arrayContaining([
   expect.objectContaining({...parent,canRecheck:true}),
   expect.objectContaining({id:revision.id,originalId:first.id,child:true,canCompare:false,canRecheck:false})
 ]));
 session(null,'different');
 expect(await read()).toEqual([]);
 session(null);
 await addJobDescription(req({jobDescription:'Requirements: SQL'}),String(first.id));
 expect(await read()).toContainEqual(expect.objectContaining({id:first.id,hasJob:true,canCompare:false,canRecheck:true}));
 sql.prepare("UPDATE analyses SET delete_at='2000-01-01' WHERE id=?").run(String(first.id));
 const remaining=await read();
 expect(remaining).toHaveLength(1);
 expect(remaining[0]).not.toHaveProperty('originalId');
 sql.exec("UPDATE resume_documents SET status='deleted'");
 expect((await read())[0].fileName).toBeNull();
 expect(fetch).not.toHaveBeenCalled();
});
it('rechecks do not spend credits or permit a different job',async()=>{
 const original=await scan();
 await expect(scan({recheckOf:original.id,jobDescription:'SQL'})).rejects.toMatchObject({code:'target_locked'});
 await revised(original.id);expect((await readAccess()).unlimited).toBe(true);
});
it('blocks foreign, expired and deleted originals and invalid claim requests',async()=>{
 const original=await scan();
 session('x');await expect(getScan(req(),String(original.id))).rejects.toMatchObject({status:403});
 session();sql.exec("UPDATE analyses SET delete_at='2020-01-01'");
 expect((await readAccess()).scans).toHaveLength(0);
 await expect(scan({recheckOf:original.id})).rejects.toMatchObject({status:410});
 expect((await change(req({action:'claim',assessment:'a'}))).status).toBe(403);
});
it('issues a single monthly allowance, then renews without rolling credits over',async()=>{
 pending();
 await syncSubscription(sub);expect(await membership('u')).toBeNull();
 const past=invoice('in_first',ts-2592020);
 await settlePeriod(sub,past,'pi_0');
 expect(await membership('u')).toBeNull();
 const next=invoice('in_renewal');
 await settlePeriod(sub,next,'pi_1');await scan();await settlePeriod(sub,next,'pi_1');
 expect(await readAccess()).toMatchObject({unlimited:true,edits:20,member:true});
 expect(sql.prepare('SELECT count(*) n FROM career_period').get()?.n).toBe(2);
 expect((await change(req({action:'claim',assessment:'wrong'}))).status).toBe(403);
 expect((await change(req({action:'claim',assessment:'a'}))).status).toBe(200);
 expect((await change(req({action:'claim',assessment:'a'}))).status).toBe(409);
 expect(sql.prepare("SELECT status FROM report_jobs").get()?.status).toBe('queued');
 expect(fetch).not.toHaveBeenCalled();
});
it('cancel at end preserves access, final cancellation and old events cannot revive it',async()=>{
 pending();await settlePeriod(sub,invoice(),'pi_1');
 await syncSubscription({...sub,cancel_at_period_end:true});
 expect((await membership('u'))?.cancel_at_end).toBe(1);
 await syncSubscription({...sub,status:'canceled',ended_at:ts});
 await settlePeriod(sub,invoice(),'pi_1');
 expect(await membership('u')).toBeNull();
});
it('full refund before invoice blocks access, partial refund retains access',async()=>{
 pending();
 const refund=(refunded:boolean)=>proEvent({} as Stripe,{type:'charge.refunded',livemode:false,data:{object:{payment_intent:'pi_1',refunded}}} as unknown as Stripe.Event);
 await refund(false);await settlePeriod(sub,invoice(),'pi_1');
 expect(await membership('u')).not.toBeNull();await refund(true);
 expect(await membership('u')).toBeNull();
});
it('rejects wrong user, amount, price, mode and duplicate period',async()=>{
 pending();const inv=invoice();
 for(const update of [{customer:'bad'},{amount_paid:1},{livemode:true},{currency:'eur'},{status:'open'}])
   await expect(settlePeriod(sub,{...inv,...update} as Stripe.Invoice,'pi_1')).rejects.toThrow();
 await expect(settlePeriod({...sub,livemode:true},inv,'pi_1')).rejects.toThrow();
 await settlePeriod(sub,inv,'pi_1');
 await expect(settlePeriod(sub,{...inv,id:'in_dupe'},'pi_2')).rejects.toThrow();
 expect(await membership('other')).toBeNull();
 env().STRIPE_MODE='live';expect(phaseThree()).toBe(false);expect(await membership('u')).toBeNull();
});
it('creates sandbox Checkout with server price and no assessment, never on a return URL',async()=>{
 const create=vi.fn(async()=>({id:'cs_test_session',url:'https://checkout.stripe.com/example',mode:'subscription',livemode:false}));
 const stub={prices:{retrieve:async()=>activePrice},checkout:{sessions:{create}}} as unknown as Stripe;
 await checkout(stub,'u',null,null);
 expect(create).toHaveBeenCalledWith(expect.objectContaining({mode:'subscription',line_items:[{price:'price_test',quantity:1}]}),expect.anything());
 expect(await membership('u')).toBeNull();
});

it('verifies signed sandbox events, rejects forged or live events and settles once across retries',async()=>{
 pending();
 const stripe=getStripeClient();
 const retrieve=vi.spyOn(stripe.subscriptions,'retrieve').mockResolvedValue(sub as never);
 const payments=vi.spyOn(stripe.invoicePayments,'list').mockResolvedValue({data:[{amount_paid:1999,payment:{payment_intent:'pi_first'}}]} as never);
 const send=(id:string,type:string,object:unknown,live=false,secret='whsec_fake')=>{
   const payload=JSON.stringify({id,type,object:'event',livemode:live,data:{object}});
   return handleStripeWebhook(payload,stripe.webhooks.generateTestHeaderString({payload,secret}));
 };
 try{
   await expect(send('evt_a','invoice.paid',invoice(),false,'whsec_bad')).rejects.toThrow(/signature/i);
   await expect(send('evt_a','invoice.paid',invoice(),true)).rejects.toThrow(/sandbox_event_required/);
   expect(retrieve).not.toHaveBeenCalled();
   await send('evt_b','invoice.payment_failed',invoice());
   expect(await membership('u')).toBeNull();
   expect((await send('evt_a','invoice.paid',invoice())).status).toBe('subscription');
   expect((await send('evt_a','invoice.paid',invoice())).status).toBe('duplicate');
   await send('evt_c','invoice.paid',invoice());
   expect(sql.prepare('SELECT count(*) n FROM career_period').get()?.n).toBe(1);
   expect((await readAccess()).unlimited).toBe(true);
   vi.spyOn(stripe.disputes,'retrieve').mockResolvedValue({id:'dp_mock',livemode:false,status:'needs_response',payment_intent:'pi_first'} as never);
   await send('evt_d','charge.dispute.created',{id:'dp_mock',payment_intent:'pi_first'});
   expect(await membership('u')).toBeNull();
   expect(fetch).not.toHaveBeenCalled();
 }finally{retrieve.mockRestore();payments.mockRestore();}
});
it('preserves the historical test order and ledger through migration',async()=>{
 sql.close();sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync('test/fixtures/production-schema.sql','utf8'));
 migrate(33,34);
 sql.exec(`INSERT INTO users (id,provider,provider_id,email,created_at,updated_at) VALUES('u','google','sim','sim@example.invalid',0,0);
INSERT INTO sessions(id,user_id,csrf_token,created_at,updated_at,expires_at) VALUES ('s','u','sim',0,0,604800);
INSERT INTO assessments(id,session_id,user_id,answers,totals,strongest,matches,created_at,updated_at) VALUES ('a','s','u','{"a":1}','{"I":5}','I','[]','2026-01-01','2026-01-01');
INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at,fulfilled_at)
 VALUES('owner_test','cs_test_owner','report','u','a',100,'usd','fulfilled','active',datetime('now'),datetime('now'),datetime('now'));
 INSERT INTO resume_usage_ledger(subject_key,updated_at,entitlement_status,scan_cap,tailor_cap,export_cap)
 VALUES('user:u',datetime('now'),'active',4,3,5);`);
 const original=()=>[sql.prepare("SELECT * FROM orders WHERE id='owner_test'").get(),sql.prepare("SELECT * FROM resume_usage_ledger WHERE subject_key='user:u'").get()];
 const before=original();migrate(35,35);
 expect(original()).toEqual(before);
 pending();await settlePeriod(sub,invoice(),'pi_migrated');
 expect((await readAccess()).member).toBe(true);
 await syncSubscription({...sub,status:'canceled',ended_at:ts});
 sql.exec(`INSERT INTO resume_documents(id,owner_session_id,owner_user_id,r2_key,original_name,declared_mime,size_bytes,sha256,status,parsed_text,delete_at,created_at,updated_at)
    VALUES('doc','s','u','example','example.docx','docx',200,'abc','parsed','Skills
SQL, Excel
Experience
- Cut costs by 40%
Education
BSc',datetime('now','+30 days'),datetime('now'),datetime('now'));`);
 const basic=await scan();
 expect(sql.prepare('SELECT requires_pack FROM analyses WHERE id=?').get(String(basic.id))?.requires_pack).toBe(0);
 expect(original()).toEqual(before);
 expect(await readAccess()).toMatchObject({unlimited:true,paid:true,member:false});
});

it('Pro opens the workspace and allows repeated same-target rechecks without debits',async()=>{
 await scan();
 pending();await settlePeriod(sub,invoice(),'pi_pro');
 const tools=await (await workspaceAccess(req() as never)).json();
 expect(tools).toMatchObject({careerPro:true,capabilities:{resumeBuilder:{state:'available'}}});
 const first=await scan({jobDescription:'Required: SQL'});
 for(let i=0;i<2;i++)await revised(first.id,'New example '+i);
 expect((await revised(first.id,'Third example')).id).toBeTruthy();
 expect(await readAccess()).toMatchObject({unlimited:true,edits:20});
 await syncSubscription({...sub,status:'canceled',ended_at:ts});
 expect(await readAccess()).toMatchObject({unlimited:true,member:false});
 expect((await getScan(req(),String(first.id))).status).toBe('jd_mapped_result');
});
it('credits a qualifying report once, restores its coaching balance after renewal and cancellation',async()=>{
 sql.exec(`INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at,fulfilled_at)
 VALUES('paid_report','cs_test_report','report','u','a',999,'usd','fulfilled','active',datetime('now'),datetime('now'),datetime('now'));
 INSERT INTO coach_ledgers(assessment_id,user_id,used_count,reserved_count,status,updated_at) VALUES('a','u',3,0,'active',datetime('now'));`);
 pending();sql.exec("UPDATE career_checkout SET upgrade_order='paid_report'");
 await settlePeriod(sub,{...invoice('in_first',ts-2592020),amount_paid:1000,amount_due:1000} as Stripe.Invoice,'pi_upgrade');
 await settlePeriod(sub,invoice('in_month2'),'pi_next');
 expect((await getCoachState('u','a')).quota.used).toBe(0);
 await syncSubscription({...sub,status:'canceled',ended_at:ts});
 expect((await getCoachState('u','a')).quota.used).toBe(3);
 expect(sql.prepare('SELECT COUNT(*) n FROM orders').get()?.n).toBe(1);
});

it('enforces both Pro caps in the database even on a last-credit race',async()=>{
 pending();await settlePeriod(sub,invoice(),'pi_limit');
 const spend=sql.prepare("UPDATE resume_usage_ledger SET tailoring_used=tailoring_used+1 WHERE subject_key='pro:in_first'");
 for(let i=0;i<20;i++)spend.run();
 expect(()=>spend.run()).toThrow();
 const consume=sql.prepare("UPDATE resume_usage_ledger SET ats_scans_used=ats_scans_used+1 WHERE subject_key='pro:in_first'");
 for(let i=0;i<60;i++)consume.run();
 expect(()=>consume.run()).toThrow();
 expect(await readAccess()).toMatchObject({unlimited:true,edits:0});
 expect((await scan()).id).toBeTruthy();
});

it('round-trips the actual PATCH response through the browser client and retries the same key',async()=>{
 const first=await scan();
 const id=String(first.id);
 const client=createResumeApiClient('http://localhost',async(url,init)=>{
   const headers=new Headers(init?.headers);headers.set('origin','http://localhost');
   return attachJob(new Request(url,{...init,headers}),{params:Promise.resolve({id})});
 });
 for(let i=0;i<2;i++){
   expect(await client.addJobDescription(id,'Required: SQL','attach-same')).toMatchObject({id,scanId:id,status:'not_started'});
 }
 expect((await readAccess()).unlimited).toBe(true);
 expect(sql.prepare('SELECT COUNT(*) n FROM job_descriptions').get()?.n).toBe(1);
});

it('recovers an unpaid-looking period from Stripe once and rejects an unrelated subscription',async()=>{
 pending();await syncSubscription(sub);
 const stripe=getStripeClient();
 const snapshot={...sub,latest_invoice:'in_first'};
 const read=vi.spyOn(stripe.subscriptions,'retrieve').mockResolvedValue(snapshot as never);
 const bill=vi.spyOn(stripe.invoices,'retrieve').mockResolvedValue(invoice() as never);
 const paid=vi.spyOn(stripe.invoicePayments,'list').mockResolvedValue({data:[{amount_paid:1999,payment:{payment_intent:'pi_recover'}}]} as never);
 const check=()=>change(req({action:'reconcile'}));
 try{
  read.mockResolvedValueOnce({...snapshot,metadata:{site,token:'not-this-checkout'}} as never);
  expect((await check()).status).toBe(409);
  read.mockResolvedValueOnce({...snapshot,latest_invoice:{}} as never);
  expect((await check()).status).toBe(409);
  expect(bill).not.toHaveBeenCalled();
  bill.mockResolvedValueOnce({...invoice(),id:'in_other'} as never);
  expect((await check()).status).toBe(409);
  bill.mockResolvedValueOnce({...invoice(),status:'open'} as never);
  expect((await check()).status).toBe(409);
  expect(await membership('u')).toBeNull();
  expect((await check()).status).toBe(200);
  await scan();
  expect((await check()).status).toBe(200);
  expect((await readAccess()).unlimited).toBe(true);
  expect(sql.prepare('SELECT COUNT(*) n FROM career_period').get()?.n).toBe(1);
  expect(fetch).not.toHaveBeenCalled();
 }finally{read.mockRestore();bill.mockRestore();paid.mockRestore();}
});

it('isolates live recurring checkout, verifies inclusive USD and pays only the bound period', async()=>{
  const e=env();
  Object.assign(e,{CAREER_PRO_SANDBOX:'0',CAREER_PRO_LIVE:'1',STRIPE_MODE:'live',BASE_URL:'https://aicareertest.work',
    STRIPE_LIVE_PRICE_PRO:'price_liveFixture',STRIPE_LIVE_PORTAL_CONFIG:'bpc_fixture',STRIPE_LIVE_UPGRADE_COUPON:'fixture',
    STRIPE_LIVE_SECRET_KEY:'sk_live_fixture',STRIPE_LIVE_WEBHOOK_SECRET:'whsec_fixture'});
  const price={...activePrice,id:'price_liveFixture',livemode:true,tax_behavior:'inclusive'};
  const create=vi.fn(async()=>({id:'cs_live_fixture',url:'https://checkout.stripe.com/example',mode:'subscription',livemode:true}));
  const stub={prices:{retrieve:async()=>price},checkout:{sessions:{create}}} as unknown as Stripe;
  expect(phaseThree()).toBe(true);
  price.tax_behavior='exclusive';
  await expect(checkout(stub,'u',null,null)).rejects.toThrow();
  price.tax_behavior='inclusive';
  const couponRead=vi.fn();
  Object.assign(stub,{coupons:{retrieve:couponRead}});
  sql.exec(`INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,fulfilled_at,created_at,updated_at)
    VALUES('past','cs_test_old','report','u','a',999,'usd','fulfilled','active',datetime('now'),datetime('now'),datetime('now'))`);
  await expect(checkout(stub,'u',null,'past')).rejects.toThrow();
  sql.exec("UPDATE orders SET checkout_session_id='cs_live_old', amount=100 WHERE id='past'");
  await expect(checkout(stub,'u',null,'past')).rejects.toThrow();
  expect(couponRead).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  sql.exec("UPDATE orders SET amount=999 WHERE id='past'");
  couponRead.mockResolvedValue({valid:false});
  await expect(checkout(stub,'u',null,'past')).rejects.toThrow();
  expect(couponRead).toHaveBeenCalledOnce();
  await checkout(stub,'u',null,null);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({success_url:'https://aicareertest.work/workspace?tab=membership&checkout=return'}),expect.anything());
  expect(await membership('u')).toBeNull();
  const token=(sql.prepare('SELECT token FROM career_checkout').get() as {token:string}).token;
  const liveSub={...sub,livemode:true,metadata:{site,token},items:{data:[{quantity:1,price}]}} as unknown as Stripe.Subscription;
  const paid=invoice();
  paid.lines.data[0].pricing!.price_details!.price=price.id;
  await expect(settlePeriod(liveSub,paid,'pi_live')).rejects.toThrow();
  await settlePeriod(liveSub,{...paid,livemode:true},'pi_live');
  expect((await membership('u'))?.paid).toBe(1999);
  expect(fetch).not.toHaveBeenCalled();
});

it('same original and same revision do not spend checks, even with another uploaded document',async()=>{
 const first=await scan();
 const replay=await revised(first.id,'  ');
 expect(replay).toMatchObject({id:first.id,reused:true});
 expect((await readAccess()).scans).toMatchObject([{canRecheck:true}]);
 const child=await revised(first.id);
 expect(child.diagnostic).toMatchObject({revision:{added:1,removed:0}});
 expect(await revised(first.id)).toMatchObject({id:child.id,reused:true});
 expect((await readAccess()).scans).toHaveLength(2);
 expect((await readAccess()).unlimited).toBe(true);
 expect(fetch).not.toHaveBeenCalled();
});
it('two simultaneous identical uploads save only one result',async()=>{
 pending();await settlePeriod(sub,invoice(),'pi_pro');
 const first=await scan();
 const pair=await Promise.allSettled([revised(first.id),revised(first.id)]);
 expect(pair.some(r=>r.status==='fulfilled')).toBe(true);
 expect((await readAccess()).scans).toContainEqual(expect.objectContaining({id:first.id,canRecheck:true}));
 expect((await readAccess()).scans).toHaveLength(2);
});
it('a past score remains intact when a job is attached and a new revision cannot compare incompatible scores',async()=>{
 const first=await scan();
 const old={scoreKind:'structure',rulesVersion:'ats-d-v3.0',score:87,writing:[]};
 sql.prepare("UPDATE analyses SET rules_version='ats-d-v3.0',diagnostic_json=? WHERE id=?").run(JSON.stringify(old),String(first.id));
 await addJobDescription(req({jobDescription:'Required: SQL'}),String(first.id));
 expect((await getScan(req(),String(first.id))).diagnostic).toMatchObject(old);
 expect((await readAccess()).scans[0].score).toBe(87);
 const child=await revised(first.id);
 const saved=await getScan(req(),String(child.id));
 expect(saved.recheck).toMatchObject({child:true,previous:undefined});
 expect(saved.diagnostic).toMatchObject({rulesVersion:'ats-d-v4.0'});
});
it('the original text in the paid editor costs zero rechecks',async()=>{
 pending();await settlePeriod(sub,invoice(),'pi_pro');
 const original=await scan();
 sql.prepare(`INSERT INTO versions(id,analysis_id,content_text,content_hash,accepted_count,status,created_at,updated_at)
   SELECT 'sameversion',?,parsed_text,'hash',0,'version_ready',datetime('now'),datetime('now') FROM resume_documents WHERE id='doc'`).run(String(original.id));
 expect(await rescanVersion(req(),'sameversion')).toMatchObject({reused:true});
 expect((await readAccess()).scans[0].canRecheck).toBe(true);
});

it('only sends selected review excerpts to their owner and leaves private files and quotas intact',async()=>{
 sql.prepare("UPDATE resume_documents SET parsed_text=? WHERE id='doc'").run('Owner\nprivate@example.org\nExperience\n- Created Excel forecasts for seasonal demand.\nSkills\nPython, Excel');
 const first=await scan({jobDescription:'Required: Python for data cleaning.'});
 const text='Created Excel forecasts for seasonal demand.';
 expect(JSON.stringify(first)).not.toContain(text);
 const read=()=>getScan(new Request('http://localhost/v1/resume/scans/'+first.id+'?source=review'),String(first.id));
 const before=await readAccess();
 const payload=await read();
 expect(payload).toMatchObject({notes:[{quote:text,rewrite:'Forecasted seasonal demand in Excel.'}],evidence:expect.arrayContaining([expect.objectContaining({quote:'Python, Excel'})])});
 expect(JSON.stringify(payload)).not.toContain('private@example.org');
 expect(JSON.stringify(sql.prepare('SELECT diagnostic_json FROM analyses WHERE id=?').get(String(first.id)))).not.toContain(text);
 expect((await readAccess()).unlimited).toBe(before.unlimited);
 session('other');await expect(read()).rejects.toMatchObject({status:403});
 session();
 sql.exec("UPDATE resume_documents SET status='deleted'");
 await expect(read()).rejects.toMatchObject({status:410});
 expect(fetch).not.toHaveBeenCalled();
});

function setupBuilder(){
 migrate(36,37);
 Object.assign(env(),{RESUME_BUILDER_V2_ENABLED:'true'});
 vi.mocked(getSession).mockResolvedValue({userId:'u',csrfToken:'test-token'} as never);
}
function postBuilder(data:object){
 const r=req(data);
 r.headers.set('cookie','__aict_csrf=test-token');r.headers.set('X-CSRF-Token','test-token');
 return builderWrite(r);
}
const builderInfo=async(id='')=>builderRead(new Request('http://localhost/api/v1/resume-builder'+(id?'?id='+id:'')));
const builderDraft=()=>({id:crypto.randomUUID(),action:'save',version:0,draft:{...empty(),name:'Test User'}});
it('checks session, CSRF, free slots, versions, ownership and expiry on builder drafts', async()=>{
 setupBuilder();
 const item=builderDraft();
 expect((await builderWrite(req(item))).status).toBe(403);
 expect(await (await builderInfo()).json()).toMatchObject({limit:1,premium:false,edits:0});
 expect((await postBuilder({...item,action:'word'})).status).toBe(403);
 expect((await postBuilder({...item,draft:{...item.draft,theme:'executive'}})).status).toBe(403);
 expect((await postBuilder(item)).status).toBe(200);
 expect((await postBuilder(builderDraft())).status).toBe(409);
 expect((await postBuilder({...item,version:1})).status).toBe(200);
 expect((await postBuilder({...item,version:1})).status).toBe(409);
 session('second');
 expect((await builderInfo(item.id)).status).toBe(404);
 session(null);
 expect((await builderInfo()).status).toBe(401);
 vi.mocked(getSession).mockResolvedValue({userId:'u',csrfToken:'test-token'} as never);
 expect((await postBuilder({...item,version:2,action:'delete'})).status).toBe(200);
 expect((await postBuilder(item)).status).toBe(200);
 sql.exec("UPDATE builder_drafts SET delete_at='2020-01-01'");
 expect((await builderInfo(item.id)).status).toBe(404);
 expect((await postBuilder(builderDraft())).status).toBe(200);
});
const editRequest=(pool='report')=>({id:crypto.randomUUID(),action:'edit',confirm:true,pool,text:'Created sales forecasts.'});
it('grants three report edits only once, blocks stale or revoked access and serves Word',async()=>{
 setupBuilder();
 sql.exec(`INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at,fulfilled_at)
 VALUES('paid_report','cs_test_report','report','u','a',999,'usd','fulfilled','active',datetime('now'),datetime('now'),datetime('now'));`);
 expect(await (await builderInfo()).json()).toMatchObject({limit:3,edits:3,premium:true});
 const word=await postBuilder({...builderDraft(),action:'word'});
 expect(word.headers.get('Content-Type')).toContain('wordprocessingml');
 for(let i=0;i<3;i++)expect((await postBuilder(builderDraft())).status).toBe(200);
 expect((await postBuilder(builderDraft())).status).toBe(409);
 const stub=vi.spyOn(polish,'generateResumePolish').mockResolvedValue([{evidenceId:'experience',suggestionText:'Forecasted sales.'}]);
 try{
  const first={...editRequest(),role:'Data Analyst'};
  expect((await postBuilder({...first,confirm:false})).status).toBe(403);
  expect((await postBuilder(first)).status).toBe(200);
  expect((await postBuilder(first)).status).toBe(409);
  for(let i=0;i<2;i++)expect((await postBuilder(editRequest())).status).toBe(200);
  expect((await postBuilder(editRequest())).status).toBe(403);
  expect(stub).toHaveBeenCalledTimes(3);
  expect(stub.mock.calls[0][0][0]).toMatchObject({targetRole:'Data Analyst',factText:first.text});
  sql.exec("UPDATE orders SET entitlement='revoked' WHERE id='paid_report'");
  expect(await (await builderInfo()).json()).toMatchObject({limit:1,edits:0,premium:false});
  expect((await postBuilder({...builderDraft(),action:'word'})).status).toBe(403);
 }finally{stub.mockRestore()}
});
it('charges only successful builder edits to the shared Pro period',async()=>{
 setupBuilder();pending();await settlePeriod(sub,invoice(),'pi_1');
 expect(await (await builderInfo()).json()).toMatchObject({limit:null,premium:true,edits:20,editPool:'subscription'});
 const stub=vi.spyOn(polish,'generateResumePolish').mockResolvedValueOnce([]).mockResolvedValue([{evidenceId:'experience',suggestionText:'Forecasted sales.'}]);
 try{
  expect((await postBuilder(editRequest('subscription'))).status).toBe(422);
  expect((await postBuilder(editRequest('subscription'))).status).toBe(200);
  expect(await (await builderInfo()).json()).toMatchObject({edits:19});
  expect(sql.prepare("SELECT tailoring_used FROM resume_usage_ledger WHERE subject_key='pro:in_first'").get()?.tailoring_used).toBe(1);
 }finally{stub.mockRestore()}
});

it('expires only stale builder data without replenishing consumed report edits',async()=>{
 setupBuilder();
 const first=builderDraft();
 expect((await postBuilder(first)).status).toBe(200);
 sql.exec(`UPDATE builder_drafts SET delete_at='2020-01-01';
 INSERT INTO builder_edits(id,user_id,source,created,complete) VALUES
 ('used','u','report:paid',1,1),('abandoned','u','report:paid',1,0),('recent','u','report:paid',unixepoch(),0);`);
 const second=builderDraft();
 expect((await postBuilder(second)).status).toBe(200);
 await cleanupResumeBuilderData({DB:env().DB,RESUME_BUCKET:{delete:async()=>{}}} as never);
 expect(sql.prepare('SELECT id FROM builder_drafts').all().map(row=>row.id)).toEqual([second.id]);
 expect(sql.prepare('SELECT id FROM builder_edits ORDER BY id').all().map(row=>row.id)).toEqual(['recent','used']);
});

it('keeps immutable owner-only history through updates, conflicts, expiry and deletion', async()=>{
 setupBuilder()
 const entry=builderDraft()
 const history=(version='')=>builderRead(new Request('http://localhost/api/v1/resume-builder?id='+entry.id+'&history='+version))
 await postBuilder(entry)
 for(let v=1;v<=11;v++)expect((await postBuilder({...entry,version:v,draft:{...entry.draft,name:'Version '+(v+1)}})).status).toBe(200)
 expect((await postBuilder({...entry,version:4})).status).toBe(409)
 expect((await (await history()).json()).versions).toHaveLength(10)
 expect((await history('1')).status).toBe(404)
 expect((await (await history('2')).json()).draft.name).toBe('Version 2')
 session('foreign')
 expect((await history('2')).status).toBe(404)
 vi.mocked(getSession).mockResolvedValue({userId:'u',csrfToken:'test-token'} as never)
 sql.exec("UPDATE builder_history SET delete_at='2020' WHERE version=2")
 expect((await history('2')).status).toBe(404)
 await postBuilder({...entry,version:12,action:'delete'})
 expect(sql.prepare('SELECT count(*) AS n FROM builder_history').get()?.n).toBe(0)
})
it('creates one private cover letter with confirmed facts only and rejects free and inactive access',async()=>{
 setupBuilder()
 Object.assign(env(),{COVER_LETTER_BUILDER_ENABLED:'true'})
 const input={action:'letter',confirm:true,id:crypto.randomUUID(),role:'Analyst',company:'Example',job:'Analyze weekly sales data.',facts:['I built dashboards.','I reduced reporting time by 25%.']}
 expect((await postBuilder(input)).status).toBe(403)
 pending();await settlePeriod(sub,invoice(),'pi_1')
 expect((await postBuilder({...input,confirm:false})).status).toBe(422)
 expect((await postBuilder({...input,facts:['One']})).status).toBe(422)
 const response=await postBuilder(input)
 expect(response.status).toBe(200)
 const result=await response.json()
 expect(await (await postBuilder(input)).json()).toEqual(result)
 const details=await getCoverLetterProject(req(),result.id)
 expect(details.sections).toHaveLength(2)
 expect(details.evidence).toHaveLength(2)
 expect(sql.prepare('SELECT count(*) AS n FROM cover_letter_projects').get()?.n).toBe(1)
 expect(sql.prepare('SELECT count(*) AS n FROM cover_letter_sections').get()?.n).toBe(2)
 expect(sql.prepare('SELECT count(*) AS n FROM resume_evidence_items').get()?.n).toBe(2)
 expect(sql.prepare('SELECT count(*) AS n FROM builder_edits').get()?.n).toBe(0)
})

it('preserves layout on save and applies the same confirmed, single-line quota to summaries and projects', async () => {
  setupBuilder();
  const item=builderDraft();
  const draft={...item.draft,layout:'portfolio',projects:'Designed a poster.',summary:'Analyst.'};
  expect((await postBuilder({...item,draft})).status).toBe(200);
  expect((await (await builderInfo(item.id)).json()).draft).toMatchObject(draft);
  const stub=vi.spyOn(polish,'generateResumePolish').mockImplementation(async ([source])=>[{evidenceId:source.id,suggestionText:'Created a poster.'}]);
  try{
    expect((await postBuilder({...editRequest('subscription'),section:'projects'})).status).toBe(403);
    pending();await settlePeriod(sub,invoice(),'pi_1');
    const req={...editRequest('subscription'),section:'projects',text:'Designed a poster.'};
    expect((await postBuilder({...req,confirm:false})).status).toBe(403);
    expect((await postBuilder({...req,section:'contact'})).status).toBe(422);
    expect((await postBuilder({...req,text:'one@example.com'})).status).toBe(422);
    expect(stub).not.toHaveBeenCalled();
    expect((await postBuilder(req)).status).toBe(200);
    expect(stub.mock.calls[0][0]).toEqual([{id:'projects',evidenceType:'projects',factText:'Designed a poster.'}]);
    expect((await postBuilder(req)).status).not.toBe(200);
    expect((await postBuilder({...editRequest('subscription'),section:'summary',text:'Designed a poster.'})).status).toBe(200);
    expect(stub.mock.calls[1][0][0].evidenceType).toBe('summary');
    expect((await (await builderInfo()).json()).edits).toBe(18);
    expect((await (await builderInfo(item.id)).json()).draft).toMatchObject(draft);
  } finally {stub.mockRestore()}
});

it.each(['subscription','report'])('requires a meaningful rewrite before charging the %s pool', async pool=>{
 setupBuilder();
 if(pool==='subscription'){
   pending();await settlePeriod(sub,invoice(),'pi_1');
 }else{
   sql.exec("INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at,fulfilled_at) VALUES('paid_report','cs_test_report','report','u','a',999,'usd','fulfilled','active',datetime('now'),datetime('now'),datetime('now'))")
 }
 const edits=async()=> (await (await builderInfo()).json()).edits;
 const start=await edits();
 const before=[{id:'job0',lines:['Reconciled vendor invoices in Excel and flagged duplicate entries.']}];
 const input={mode:'Advanced',whole:true,target:'Accountant',focus:[],blocks:[{id:'job0',lines:['Checked invoices.','Used Excel to identify duplicate vendor charges.']}]};
 const req={...editRequest(pool),action:'generate',account:'u',input,baseline:comparison(before)};
 const stub=vi.spyOn(writer,'generateSections').mockResolvedValue([{...before[0],reason:'clarity'}]);
 try{
   expect((await postBuilder({...req,baseline:[{id:'invalid'}]})).status).toBe(422);
   expect(stub).not.toHaveBeenCalled();
   const response=await postBuilder(req);
   expect(response.status).toBe(422);
   expect(await response.json()).toMatchObject({error:{code:'TOO_SIMILAR'}});
   expect(stub.mock.calls[0][0]).not.toHaveProperty('baseline');
   expect(await edits()).toBe(start);
   expect(sql.prepare('SELECT count(*) AS n FROM builder_edits').get()?.n).toBe(0);
   expect(stub).toHaveBeenCalledTimes(2);
   expect(stub.mock.calls[1][3]).toMatchObject({retry:'rewrite'});
   // Weak first draft and successful retry must share one active reservation.
   stub.mockResolvedValueOnce([{...before[0],reason:'clarity'}])
    .mockImplementationOnce(async()=>{
     expect(sql.prepare('SELECT count(*) AS n FROM builder_edits WHERE complete=0').get()?.n).toBe(1);
     return [{id:'job0',reason:'clarity',lines:['Screened vendor invoices for duplicate charges through spreadsheet checks in Excel.']}];
    });
   expect((await postBuilder(req)).status).toBe(200);
   expect((await postBuilder(req)).status).toBe(409);
   expect(await edits()).toBe(start-1);
   expect(stub).toHaveBeenCalledTimes(4);
   expect(sql.prepare('SELECT count(*) AS n FROM builder_edits WHERE complete=1').get()?.n).toBe(1);
 }finally{stub.mockRestore()}
})
it('protects a full resume rewrite with the existing reservation, consent and replay checks',async()=>{
 setupBuilder();
 const input={mode:'Balanced',target:'Analyst',focus:['SQL'],blocks:[{id:'job0',lines:['Created reports using SQL.']}]};
 const req={...editRequest('subscription'),action:'generate',input};
 const stub=vi.spyOn(writer,'generateSections').mockResolvedValue([]);
 try{
 expect((await postBuilder(req)).status).toBe(403);
 pending();await settlePeriod(sub,invoice(),'pi_1');
 expect((await postBuilder({...req,confirm:false})).status).toBe(403);
 expect((await postBuilder({...req,pool:'report'})).status).toBe(403);
 expect((await postBuilder({...req,input:{...input,target:'foo@example.com'}})).status).toBe(422);
 expect(stub).not.toHaveBeenCalled();
 expect((await postBuilder(req)).status).toBe(422);
 expect((await (await builderInfo()).json()).edits).toBe(20);
 stub.mockResolvedValue([{id:'job0',lines:['Built reports using SQL.'],reason:'clarity'}]);
 expect((await postBuilder(req)).status).toBe(200);
 expect((await postBuilder(req)).status).toBe(409);
 expect((await (await builderInfo()).json()).edits).toBe(19);
 expect(stub).toHaveBeenCalledTimes(2);
 }finally{stub.mockRestore()}
})

it('binds generation to the displayed account and pool, including a report after monthly edits run out', async()=>{
 setupBuilder()
 sql.exec("INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at,fulfilled_at) VALUES('paid_report','cs_test_report','report','u','a',999,'usd','fulfilled','active',datetime('now'),datetime('now'),datetime('now'))")
 pending();await settlePeriod(sub,invoice(),'pi_1');
 const request={...editRequest('subscription'),account:'u',action:'generate',input:{omitSummary:true,mode:'Balanced',target:'Analyst',focus:[],blocks:[{id:'job1',lines:['Created reports using SQL.']}]}}
 const output=[{id:'job1',lines:['Used SQL to create reports.'],reason:'clarity'}]
 const stub=vi.spyOn(writer,'generateSections').mockResolvedValue(output)
 try{
 expect(await (await builderInfo()).json()).toMatchObject({account:'u',reports:true,pro:true,editPool:'subscription',edits:20})
 expect((await postBuilder({...request,account:'different'})).status).toBe(403)
 expect(stub).not.toHaveBeenCalled()
 for(let i=0;i<19;i++)sql.exec("UPDATE resume_usage_ledger SET tailoring_used=tailoring_used+1 WHERE subject_key='pro:in_first'")
 stub.mockImplementationOnce(async()=>{
 sql.exec("UPDATE resume_usage_ledger SET tailoring_used=tailor_cap WHERE subject_key='pro:in_first'")
 return output
 })
 expect((await postBuilder(request)).status).toBe(403)
 expect(sql.prepare('SELECT count(*) AS n FROM builder_edits').get()?.n).toBe(0)
 expect(await (await builderInfo()).json()).toMatchObject({editPool:'report',edits:3})
 expect((await postBuilder(request)).status).toBe(403)
 expect(stub).toHaveBeenCalledTimes(1)
 const confirmed={...request,pool:'report'}
 expect((await postBuilder(confirmed)).status).toBe(200)
 expect((await postBuilder(confirmed)).status).toBe(409)
 expect((await (await builderInfo()).json()).edits).toBe(2)
 expect(stub.mock.calls[1][0]).toMatchObject({omitSummary:true})
 }finally{stub.mockRestore()}
})
it('does not consume an edit when a report is revoked while suggestions are generated',async()=>{
 setupBuilder()
 sql.exec("INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at,fulfilled_at) VALUES('paid_report','cs_test_report','report','u','a',999,'usd','fulfilled','active',datetime('now'),datetime('now'),datetime('now'))")
 const stub=vi.spyOn(writer,'generateSections').mockImplementationOnce(async()=>{
 sql.exec("UPDATE orders SET entitlement='revoked' WHERE id='paid_report'")
 return [{id:'job1',lines:['Built reports.'],reason:'clarity'}]
 })
 try{
 const result=await postBuilder({...editRequest(),account:'u',action:'generate',input:{mode:'Balanced',target:'',focus:[],blocks:[{id:'job1',lines:['Created reports.']}]}})
 expect(result.status).toBe(403)
 expect(sql.prepare('SELECT count(*) AS n FROM builder_edits').get()?.n).toBe(0)
 }finally{stub.mockRestore()}
})

it('only exposes a live saved role to its owner through the new builder',async()=>{
 setupBuilder();
 sql.exec("INSERT INTO journey_targets(target_id,user_id,target_type,role_title,jd_text,created_at,updated_at,delete_at) VALUES('example','u','job','Analyst','SQL and Excel','2026','2026','9999-01-01')");
 const get=()=>builderRead(new Request('http://localhost/api/v1/resume-builder?target=example'));
 const res=await get();
 expect(res.status).toBe(200);
 expect(await res.json()).toMatchObject({account:'u',role:'Analyst',posting:'SQL and Excel',truncated:false});
 session('other');
 expect((await get()).status).toBe(404);
 session(null);
 expect((await get()).status).toBe(401);
 session();
 sql.exec("UPDATE journey_targets SET delete_at='2020-01-01'");
 expect((await get()).status).toBe(404);
});

it('retains a verified work rewrite on a profile retry, bills only a completed result',async()=>{
 setupBuilder();
 pending(); await settlePeriod(sub,invoice(),'pi_1');
 const blocks=[{id:'job0',lines:['Checked inventory records.','Compared warehouse counts with records in Excel.']}];
 const input={mode:'Advanced',whole:true,target:'Operations Manager',focus:[],blocks};
 const req={...editRequest('subscription'),action:'generate',account:'u',input,baseline:comparison([...blocks,{id:'summary',lines:['Operations manager.']}])};
 const work={id:'job0',reason:'clarity',lines:['Reconciled warehouse inventory records against physical counts in Excel.']};
 const profile={id:'summary',reason:'profile',lines:['Inventory reconciliation experience includes reviewing warehouse counts in Excel.'],refs:['job0:0','job0:1']};
 const stub=vi.spyOn(writer,'generateSections').mockResolvedValueOnce([work]).mockResolvedValueOnce([]);
 try {
   const first=await postBuilder(req);
   expect(await first.json()).toMatchObject({error:{code:'PROFILE_INCOMPLETE'},preview:[work]});
   expect(stub.mock.calls[1][3]).toMatchObject({profileOnly:true});
   expect((await (await builderInfo()).json()).edits).toBe(20);
   stub.mockResolvedValueOnce([work]).mockResolvedValueOnce([profile]);
   const next=await postBuilder({...req,id:crypto.randomUUID()});
   expect(await next.json()).toMatchObject({revisions:[work,profile]});
   expect((await (await builderInfo()).json()).edits).toBe(19);
 } finally {stub.mockRestore()}
});
