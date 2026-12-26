// Opt-in loopback integration. No real sessions, user data or production bindings.
import { test, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { env } from '@/lib/server/env';
import { signSession } from '@/lib/server/session';
import { getStripeClient } from '@/lib/server/stripe';
import { POST as hook } from '@/app/api/v1/webhooks/stripe/route';
import { POST as command } from '@/app/api/v1/membership/route';
import { GET as scans } from '@/app/api/v1/workspace/resume/route';
vi.mock('@/lib/server/env',()=>({env:vi.fn()}));
function check(ok,reason){if(!ok)throw Error(reason)}
function localDB(sql) {
 sql.exec(readFileSync('test/fixtures/production-schema.sql','utf8'));
 for(const f of readdirSync('migrations').sort()) if(/^003[345].*sql$/.test(f))sql.exec(readFileSync('migrations/'+f,'utf8'));
 sql.exec(`PRAGMA foreign_keys=ON;
 INSERT INTO users(id,provider,provider_id,email,created_at,updated_at) VALUES('u','google','local-simulation','qa@example.invalid',0,0);
 INSERT INTO sessions(id,user_id,csrf_token,created_at,updated_at,expires_at) VALUES ('s','u','sim',0,0,unixepoch()+3600);
 INSERT INTO assessments(id,session_id,user_id,answers,totals,strongest,matches,created_at,updated_at) VALUES('a','s','u','{}','{}','I','[]',datetime('now'),datetime('now'));
 INSERT INTO orders(id,checkout_session_id,plan,user_id,assessment_id,amount,currency,status,entitlement,created_at,updated_at,fulfilled_at)
 VALUES('local_upgrade','cs_test_receipt','report','u','a',999,'usd','fulfilled','active',datetime('now'),datetime('now'),datetime('now'));`);
  const db = {
    prepare(query) {
      const statement = sql.prepare(query);
      let params = [];
      return {
        bind(...values) {
          params = values;
          return this;
        },
        async first() {
          return statement.get(...params) ?? null;
        },
        async all() {
          return { results: statement.all(...params) };
        },
        async run() {
          return { meta: statement.run(...params) };
        },
      };
    },
    async batch(ops) {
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

 return db;
}
test('Stripe sandbox app checkout and signed billing events',async()=>{
 const upgradeFlow=process.env.STRIPE_SANDBOX_UPGRADE==='1';
 const firstAmount=upgradeFlow?1000:1999;
 const cfg=parseEnv(readFileSync('.env.stripe-sandbox.local','utf8'));
 check(cfg.STRIPE_MODE==='test'&&cfg.CAREER_PRO_SANDBOX==='1'&&cfg.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_'),'test credentials required');
 const root='http://127.0.0.1:3493';
 check(cfg.BASE_URL===root,'loopback only');
 const sql=new DatabaseSync(':memory:');
 const bindings={...cfg,SESSION_SECRET:randomUUID(),DB:localDB(sql),DEEPSEEK_API_KEY:undefined};
 env.mockReturnValue(bindings);
 const cookie='__aict_session='+await signSession('s',bindings.SESSION_SECRET);
 const stripe=getStripeClient();
 const request=body=>new Request(root+'/v1/membership',{method:'POST',headers:{cookie,origin:root,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const run=async(action,extra={})=>{
  const res=await command(request({action,...extra}));
  check(res.ok,action+' route status '+res.status);return res.json();
 };
 const balance=async()=> (await scans(request({}))).json();
 let target, cli, customer, clock, subId, finished=false;
 const server=createServer(async(q,r)=>{
  if(q.headers.host!=='127.0.0.1:3493'){r.writeHead(400).end();return}
  if(q.method==='GET'&&q.url==='/checkout'&&target){
    r.writeHead(303,{Location:target,'Cache-Control':'no-store'}).end();return;
  }
  if(q.method==='GET'&&q.url==='/workspace?tab=resume&checkout=return'){
    r.writeHead(200,{'Content-Type':'text/plain'}).end('Sandbox checkout returned. The app checks payment through the signed Stripe webhook.');return;
  }
  if(q.method!=='POST'||q.url!=='/v1/webhooks/stripe'){r.writeHead(404).end();return}
  try{
   let raw='';q.setEncoding('utf8');for await(const part of q){raw+=part;if(raw.length>2000000)throw Error()}
   const sig=q.headers['stripe-signature'];
   const ev=await stripe.webhooks.constructEventAsync(raw,sig,bindings.STRIPE_TEST_WEBHOOK_SECRET);
   const obj=ev.data.object;
   if(ev.livemode!==false||!customer||obj.customer!==customer.id){r.writeHead(200).end();return}
   const response=await hook(new Request(root+q.url,{method:'POST',body:raw,headers:{'stripe-signature':sig}}));
   const kind=(await response.json()).status;
   console.log('HOOK',ev.type,response.status,kind);
   r.writeHead(response.status).end();
  }catch(e){console.log("Forwarder rejected event",e?.name);r.writeHead(400).end()}
 });
 const until=async(fn,msg,n=80)=>{for(let i=0;i<n;i++){if(await fn())return;await wait(1000)}throw Error(msg)};
 const advance=async(time)=>{
  await stripe.testHelpers.testClocks.advance(clock.id,{frozen_time:time});
  await until(async()=>{await wait(1500);clock=await stripe.testHelpers.testClocks.retrieve(clock.id);return clock.status==='ready'},'clock timeout',35);
 };
 try{
  const account=await stripe.accounts.retrieve();
  check(account.id==='acct_1TteTtF7jRK8I6EK','Unexpected test account');
  const price=await stripe.prices.retrieve(cfg.STRIPE_TEST_PRICE_PRO);
  check(!price.livemode&&price.recurring?.interval==='month'&&price.unit_amount===1999,'wrong price');
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(3493,'127.0.0.1',ok)});
  const exe='../Career-Membership-3/stripe-cli-v1.57.0/stripe.exe';
  const listenerEvents=['invoice.paid','invoice.payment_failed','customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','checkout.session.completed','checkout.session.expired'];
  bindings.STRIPE_TEST_WEBHOOK_SECRET='';
  cli=spawn(exe,['listen','--events',listenerEvents.join(','),'--forward-to',root+'/v1/webhooks/stripe'],{windowsHide:true,env:{...process.env,STRIPE_API_KEY:cfg.STRIPE_TEST_SECRET_KEY,STRIPE_CLI_TELEMETRY_OPTOUT:'1'}});
  for(const stream of [cli.stdout,cli.stderr])stream.on('data',b=>{
   const value=b.toString().match(/whsec_[a-zA-Z0-9]+/)?.[0];
   if(value)bindings.STRIPE_TEST_WEBHOOK_SECRET=value;
   if(/error|failed|disconnected/i.test(b.toString()))console.log('CLI connection warning');
   if(/invoice.paid/.test(b.toString()))console.log('CLI received invoice.paid');
  });
  await until(()=>!!bindings.STRIPE_TEST_WEBHOOK_SECRET,'Stripe listener unavailable',28);
  console.log('Stripe sandbox and local signature listener ready');
  const upgrade=await run('subscribe',{upgrade:'local_upgrade'});
  check(upgrade.url.startsWith('https://checkout.stripe.com/'),'checkout URL');
  const pending=()=>sql.prepare("SELECT * FROM career_checkout WHERE state NOT IN ('ended','expired')").get();
  const quote=await stripe.checkout.sessions.retrieve(pending().checkout_id);
  check(quote.amount_total===1000&&!quote.livemode&&quote.mode==='subscription','wrong upgrade total');
  console.log('Upgrade Checkout verified',quote.amount_total,'USD cents');
  await run('abandon');
  // Supply a test-clock customer for this test only. All Stripe requests go to Stripe.
  clock=await stripe.testHelpers.testClocks.create({frozen_time:Math.floor(Date.now()/1000),name:'Career Pro local verification'});
  customer=await stripe.customers.create({test_clock:clock.id,email:'career-pro-qa@example.com',name:'Career Pro QA'});
  if(process.env.STRIPE_SANDBOX_CARD_FIXTURE!=='1'){
   const card=await stripe.paymentMethods.attach('pm_card_visa',{customer:customer.id});
   await stripe.paymentMethods.update(card.id,{allow_redisplay:'always',billing_details:{name:'Career Pro QA',email:'career-pro-qa@example.com',address:{country:'US',postal_code:'10001',line1:'100 Test Street',city:'New York',state:'NY'}}});
   await stripe.customers.update(customer.id,{invoice_settings:{default_payment_method:card.id}});
  }
  let tick=clock.frozen_time;
  sql.function('unixepoch',()=>tick);
  const original=stripe.checkout.sessions.create.bind(stripe.checkout.sessions);
  const inject=vi.spyOn(stripe.checkout.sessions,'create').mockImplementation((data,opts)=>original({...data,customer:customer.id},opts));
  const checkout=await run('subscribe',upgradeFlow?{upgrade:'local_upgrade'}:{});inject.mockRestore();
  const session=await stripe.checkout.sessions.retrieve(pending().checkout_id);
  check(!session.livemode&&session.amount_total===firstAmount&&session.customer===customer.id&&session.mode==='subscription','unexpected checkout amount');
  check(!(await balance()).member,'granted before payment');
  target=checkout.url;
  console.log('READY http://127.0.0.1:3493/checkout · initial amount',session.amount_total,'test clock',clock.id);
  if(process.env.STRIPE_SANDBOX_CARD_FIXTURE==='1'){
   // Independent test payment via the documented Stripe test PaymentMethod API.
   // Do not submit or leave a second hosted checkout open.
   const pm=await stripe.paymentMethods.attach('pm_card_visa',{customer:customer.id});
   const payment=await stripe.subscriptions.create({customer:customer.id,default_payment_method:pm.id,
    items:[{price:price.id}],...(upgradeFlow?{discounts:[{coupon:cfg.STRIPE_TEST_UPGRADE_COUPON}]}:{}),metadata:session.metadata},{idempotencyKey:'qa-'+clock.id});
   check(payment.status==='active'&&!payment.livemode,'payment fixture');
   console.log('Payment via sandbox API test card');
  }
  await until(()=>sql.prepare('SELECT count(*) n FROM career_period').get().n===1,'payment not received',process.env.STRIPE_SANDBOX_CARD_FIXTURE==='1'?70:780);
  if(process.env.STRIPE_SANDBOX_CARD_FIXTURE==='1')await stripe.checkout.sessions.expire(session.id);
  target=null;subId=pending().subscription;
  const first=await balance();
  check(first.member&&first.remaining===60&&first.edits===20,'first grant');
  if(upgradeFlow)check(sql.prepare("SELECT COUNT(*) n FROM career_benefits WHERE user_id='u' AND report_order='local_upgrade' AND assessment='a'").get().n===1,'upgrade link');
  console.log('Paid',subId,'initial credits',first.remaining,first.edits);
  sql.exec("UPDATE resume_usage_ledger SET ats_scans_used=1,tailoring_used=1 WHERE subject_key LIKE 'pro:%'");
  check((await balance()).remaining===59&&(await balance()).edits===19,'debit');
  check((await run('manage')).url.startsWith('https://billing.stripe.com/'),'portal');
  const end=()=>sql.prepare('SELECT MAX(end_at) t FROM career_period').get().t;
  const renew=end();await advance(renew+120);await advance(renew+8000);
  tick=clock.frozen_time;
  const renewed=()=>sql.prepare('SELECT count(*) n FROM career_period').get().n===2;
  for(let n=0;n<12&&!renewed();n++)await wait(1000);
  console.log(renewed()?'Renewal received via signed webhook':'Checking paid renewal directly via Stripe API');
  await run('reconcile');
  check(renewed(),'renewal missing');
  check((await balance()).remaining===60&&(await balance()).edits===20,'reset');
  console.log('Renewed, monthly credits reset from 59/19 to 60/20');
  await run('cancel');check((await balance()).member&&pending().cancel_at_end===1,'period-end access');
  await run('resume');check(!pending().cancel_at_end,'resume');
  await run('cancel');check(pending().cancel_at_end===1,'cancel');
  await advance(end()+7200);tick=clock.frozen_time;
  for(let n=0;n<12&&pending();n++)await wait(1000);
  if(pending())await command(request({action:'reconcile'}));
  check(!pending(),'cancellation missing');
  const free=await balance();
  const invoices=await stripe.invoices.list({subscription:subId});
  check(!free.member&&free.remaining===5&&invoices.data.length===2&&invoices.data.every(i=>i.status==='paid'&&i.currency==='usd')&&invoices.data.find(i=>i.billing_reason==='subscription_create')?.amount_paid===firstAmount&&invoices.data.find(i=>i.billing_reason==='subscription_cycle')?.amount_paid===1999,'period end');
  check(sql.prepare("SELECT COUNT(*) n FROM orders WHERE id='local_upgrade' AND entitlement='active'").get().n===1,'legacy report');
  console.log('Paid invoices confirmed in USD cents',firstAmount,1999);
  finished=true;
  console.log('PASS. Two paid sandbox invoices, end-of-term cancel, free 5 restored, old order retained.');
 }catch(err){
   const safe=String(err?.message||'error').replace(/(?:sk_|rk_|whsec_|cs_test_)[a-zA-Z0-9_]+/g,'[redacted]').slice(0,120);
   throw Error(safe);
 }finally{
  cli?.kill();server.close();
  if(customer&&!finished){
   const list=await stripe.subscriptions.list({customer:customer.id,status:'all'});
   for(const sub of list.data)if(!sub.livemode&&sub.status==='active'&&sub.metadata.site==='aict_career_pro_v1')await stripe.subscriptions.cancel(sub.id);
  }
  sql.close();
 }
});
