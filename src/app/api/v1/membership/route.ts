import { env } from '@/lib/server/env';
import { getSession } from '@/lib/server/session';
import { getStripeClient } from '@/lib/server/stripe';
import { checkout, syncSubscription, reconcilePaidPeriod } from '@/lib/server/career-billing';
import { membership, phaseThree, proConfig, billingOrigin } from '@/lib/server/career-access';
import { resultHistory } from '@/lib/server/result-history';

const reply=(data:object,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'}});
export async function GET(req:Request) {
  if(!phaseThree()) return reply({enabled:false});
  const session=await getSession(req);
  if(!session?.userId)return reply({enabled:true,signedIn:false});
  const db=env().DB, user=session.userId;
  const pending=await db.prepare("SELECT state,subscription,scan_id,upgrade_order FROM career_checkout WHERE user_id=? AND state NOT IN ('ended','expired')").bind(user).first();
  const current=await membership(user);
  const benefit=await db.prepare('SELECT assessment FROM career_benefits WHERE user_id=?').bind(user).first();
  const ledger=current && await db.prepare('SELECT ats_scans_used,tailoring_used FROM resume_usage_ledger WHERE subject_key=?').bind(current.ledger).first();
  const upgrade=!pending && !benefit && proConfig().coupon && await db.prepare(`SELECT id FROM orders o WHERE user_id=? AND plan='report' AND amount=999 AND lower(currency)='usd' AND substr(checkout_session_id,1,8)=? AND refund_status='none' AND status='fulfilled' AND entitlement='active'
    AND datetime(fulfilled_at)>datetime('now','-30 days') AND NOT EXISTS(SELECT 1 FROM orders x WHERE x.original_order_id=o.id AND x.status IN ('checkout_pending','processing','paid','fulfilled'))
    AND NOT EXISTS(SELECT 1 FROM career_checkout c WHERE c.user_id=o.user_id AND subscription IS NOT NULL)
    ORDER BY fulfilled_at DESC LIMIT 1`).bind(user,proConfig().sessionPrefix).first();
  return reply({enabled:true,signedIn:true,state:pending?.state,active:!!current,
    canManage:!!pending?.subscription,scan:pending?.scan_id,upgrade:pending?.upgrade_order||upgrade?.id,
    until:current?.end_at,cancel:!!current?.cancel_at_end,assessment:benefit?.assessment,
    scans:ledger?60-ledger.ats_scans_used:0,edits:ledger?20-ledger.tailoring_used:0,
    choices:current&&!benefit?(await resultHistory(session)).filter(x=>x.access==='free'&&!x.processing).map(({id,title,date})=>({id,title,date})):[]});
}

export async function POST(req:Request) {
  if(!phaseThree())return reply({error:'Membership unavailable.'},404);
  if(req.headers.get('origin')!==new URL(req.url).origin||!req.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Invalid origin.'},403);
  const session=await getSession(req), user=session?.userId;
  if(!user)return reply({error:'Sign in first.'},401);
  const db=env().DB, body=await req.json().catch(()=>null);
  try {
    if(body?.action==='claim' && typeof body.assessment==='string'){
      const current=await membership(user);
      if(!current)return reply({error:'No active membership.'},403);
      const assessment=body.assessment;
      const owner=await db.prepare(`SELECT id FROM assessments WHERE id=? AND user_id=? AND strongest<>'' AND matches<>'[]'`).bind(assessment,user).first();
      if(!owner)return reply({error:'Select a completed test you own.'},403);
      const result=await db.prepare(`INSERT OR IGNORE INTO career_benefits(user_id,invoice,assessment,report_order,claimed_at)
        SELECT user_id,invoice,?,'included_'||invoice,unixepoch() FROM career_active
        WHERE invoice=? AND user_id=? AND NOT EXISTS(SELECT 1 FROM orders WHERE assessment_id=? AND status IN ('processing','checkout_pending','paid','fulfilled'))`)
        .bind(assessment,current.invoice,user,assessment).run();
      if(!result.meta.changes)return reply({error:'Report already claimed or unavailable.'},409);
      return reply({ok:true});
    }
    const stripe=getStripeClient();
    if(body?.action==='reconcile') {
      const active=await reconcilePaidPeriod(stripe,user);
      return active ? reply({ok:true}) : reply({error:'No paid period is available yet. Check billing or try again later.'},409);
    }
    if(body?.action==='subscribe') {
      const url=await checkout(stripe,user,typeof body.scan==='string'?body.scan:null,typeof body.upgrade==='string'?body.upgrade:null);
      return reply({url});
    }
    const sub=await db.prepare("SELECT * FROM career_checkout WHERE user_id=? AND state NOT IN ('expired','ended')").bind(user).first();
    if(!sub)return reply({error:'No subscription found.'},404);
    if(body?.action==='abandon' && sub.state==='pending' && sub.checkout_id){
      const ended=await stripe.checkout.sessions.expire(sub.checkout_id);
      if(ended.status!=='expired'||ended.livemode!==proConfig().live)throw Error();
      await db.prepare("UPDATE career_checkout SET state='expired' WHERE token=? AND state='pending'").bind(sub.token).run();
      return reply({ok:true});
    }
    if(sub.subscription && ['cancel','resume','manage'].includes(body?.action)){
      if(body.action==='manage'){
        const origin=billingOrigin();
        return reply({url:(await stripe.billingPortal.sessions.create({customer:sub.customer,configuration:proConfig().portal,return_url:origin+'/workspace?tab=membership'})).url});
      }
      const updated=await stripe.subscriptions.update(sub.subscription,{cancel_at_period_end:body.action==='cancel'});
      await syncSubscription(updated);
      return reply({ok:true});
    }
    return reply({error:'Unsupported action.'},400);
  } catch {return reply({error:'Could not verify this request with Stripe. Refresh before retrying.'},409);}
}