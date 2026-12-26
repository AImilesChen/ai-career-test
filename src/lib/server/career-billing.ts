import type Stripe from 'stripe';
import { env } from './env';
import { phaseThree, proConfig, billingOrigin } from './career-access';
import { getAddonEligibility } from './commerce-remediation';

export const site = 'aict_career_pro_v1';
type Checkout = {token:string;user_id:string;price:string;customer:string|null;subscription:string|null;checkout_id:string|null;upgrade_order:string|null;scan_id:string|null;state:string};
const database = () => env().DB;
const idOf = (v:string | {id:string} | null | undefined) => typeof v==='string'?v:v?.id;
const now = () => Math.floor(Date.now()/1000);
function check(value:unknown):asserts value {
  if (!value) throw new Error('subscription_verification_failed');
}
function priceId() {
  const price = proConfig().price;
  check(phaseThree() && price?.startsWith('price_'));
  return price!;
}
export async function checkout(stripe:Stripe,user:string,scan:string|null,upgrade:string|null) {
  const db=database(), price=priceId();
  const plan=await stripe.prices.retrieve(price);
  check((!proConfig().live || plan.tax_behavior==='inclusive') && plan.livemode===proConfig().live && plan.active && plan.id===price && plan.currency==='usd' && plan.unit_amount===1999 &&
    plan.type==='recurring' && plan.recurring?.interval==='month' && plan.recurring.interval_count===1 && plan.recurring.usage_type==='licensed');
  if(scan) check(await db.prepare("SELECT id FROM analyses WHERE id=? AND owner_user_id=? AND delete_at>? AND status IN ('no_jd_result','jd_mapped_result','scan_ready')").bind(scan,user,new Date().toISOString()).first());
  if(upgrade){
    const order=await db.prepare("SELECT assessment_id FROM orders WHERE id=? AND user_id=? AND plan='report' AND amount=999 AND lower(currency)='usd' AND substr(checkout_session_id,1,8)=? AND refund_status='none' AND status='fulfilled' AND entitlement='active' AND datetime(fulfilled_at)>datetime('now','-30 days')").bind(upgrade,user,proConfig().sessionPrefix).first();
    const retry=await db.prepare("SELECT token FROM career_checkout WHERE user_id=? AND upgrade_order=? AND state='pending'").bind(user,upgrade).first();
    check(order && (retry || (await getAddonEligibility(user,order.assessment_id,upgrade)).eligible));
    check(!await db.prepare("SELECT 1 FROM career_checkout WHERE user_id=? AND subscription IS NOT NULL").bind(user).first());
    check(!await db.prepare("SELECT 1 FROM orders WHERE original_order_id=? AND status IN ('checkout_pending','processing','paid','fulfilled')").bind(upgrade).first());
    check(proConfig().coupon);
    const coupon=await stripe.coupons.retrieve(proConfig().coupon!,{expand:['applies_to']});
    check(coupon.applies_to?.products?.includes(idOf(plan.product)!));
    check(coupon.livemode===proConfig().live && coupon.valid && coupon.duration==='once' && coupon.amount_off===999 && coupon.currency==='usd');
  }
  const origin=billingOrigin();
  await db.prepare("UPDATE career_checkout SET state='expired' WHERE user_id=? AND state='pending' AND created<? AND checkout_id IS NULL").bind(user,now()-86460).run();
  await db.prepare("INSERT OR IGNORE INTO career_checkout(token,user_id,price,scan_id,created,upgrade_order) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user,price,scan,now(),upgrade).run();
  const row:Checkout=await db.prepare("SELECT * FROM career_checkout WHERE user_id=? AND state NOT IN ('ended','expired')").bind(user).first();
  check(row?.state==='pending' && row.price===price && row.upgrade_order===upgrade && row.scan_id===scan);
  const metadata={site,token:row.token};
  const back=origin+(scan?'/ats-resume-checker/scan/'+encodeURIComponent(scan):'/workspace?tab=membership');
  const session=await stripe.checkout.sessions.create({
    mode:'subscription',payment_method_types:['card'],line_items:[{price,quantity:1}],
    metadata,subscription_data:{metadata},client_reference_id:row.token,
    ...(upgrade?{discounts:[{coupon:proConfig().coupon!}]}:{}),
    success_url:back+(scan?'?':'&')+'checkout=return',cancel_url:back,
  },{idempotencyKey:'career-pro-'+row.token});
  check(session.livemode===proConfig().live && session.mode==='subscription' && session.url && session.id.startsWith(proConfig().sessionPrefix));
  await db.prepare('UPDATE career_checkout SET checkout_id=? WHERE token=?').bind(session.id,row.token).run();
  return session.url;
}

// Fetch the current subscription on every lifecycle callback. A delayed update
// can never supersede cancellation, and a Checkout redirect never grants access.
export async function syncSubscription(sub:Stripe.Subscription) {
  check(sub.livemode===proConfig().live && sub.metadata.site===site && sub.items.data.length===1);
  const row:Checkout=await database().prepare('SELECT * FROM career_checkout WHERE token=?').bind(sub.metadata.token).first();
  const line=sub.items.data[0], p=line.price;
  check(row && row.price===priceId() && p.id===row.price && p.unit_amount===1999 && p.currency==='usd' && p.livemode===proConfig().live &&
    p.recurring?.interval==='month' && p.recurring.interval_count===1 && line.quantity===1);
  const customer=idOf(sub.customer);
  check(customer && (!row.customer || customer===row.customer) && (!row.subscription || row.subscription===sub.id));
  const ended=['canceled','incomplete_expired'].includes(sub.status);
  const state=ended?'ended':sub.status;
  const result=await database().prepare(`UPDATE career_checkout SET subscription=?,customer=?,state=?,cancel_at_end=?,ended=?
    WHERE token=? AND state NOT IN ('expired','ended') AND (subscription IS NULL OR subscription=?) AND (customer IS NULL OR customer=?)`)
    .bind(sub.id,customer,state,Number(!!sub.cancel_at_period_end),ended?(sub.ended_at||now()):null,row.token,sub.id,customer).run();
  return result.meta.changes && !ended ? row : null;
}
export async function settlePeriod(sub:Stripe.Subscription,inv:Stripe.Invoice,payment:string){
  const details=inv.parent?.subscription_details;
  const line=inv.lines.data[0],first=inv.billing_reason==='subscription_create';
  check(details && idOf(details.subscription)===sub.id && idOf(inv.customer)===idOf(sub.customer) &&
    inv.livemode===proConfig().live && inv.status==='paid' && inv.currency==='usd' && inv.amount_remaining===0 && payment.startsWith('pi_') &&
    (first||inv.billing_reason==='subscription_cycle') && !inv.lines.has_more && inv.lines.data.length===1 &&
    line.pricing?.price_details?.price===priceId() && line.quantity===1 && line.amount===1999 &&
    line.period.start<line.period.end && line.period.end-line.period.start<=32*86400);
  const row=await syncSubscription(sub);
  if(!row || !['active','past_due'].includes(sub.status))return;
  const amount=first && row.upgrade_order ? 1000:1999;
  check(inv.amount_paid===amount && inv.amount_due===amount);
  await database().prepare(`INSERT INTO career_period(invoice,subscription,start_at,end_at,paid,payment_ref)
    VALUES(?,?,?,?,?,?) ON CONFLICT(invoice) DO NOTHING`)
    .bind(inv.id,sub.id,line.period.start,line.period.end,amount,payment).run();
}
async function confirmPayment(stripe:Stripe,sub:Stripe.Subscription,invoice:Stripe.Invoice) {
    check(invoice.id && invoice.livemode===proConfig().live && invoice.status==='paid');
    const payments=await stripe.invoicePayments.list({invoice:invoice.id,status:'paid',limit:2});
    const ref=idOf(payments.data[0]?.payment.payment_intent);
    check(ref && payments.data.length===1 && payments.data[0].amount_paid===invoice.amount_paid);
    await settlePeriod(sub,invoice,ref);
}

// Recovery can only use a previously bound Checkout or subscription owned by
// the authenticated account. Nothing in a browser return URL grants access.
export async function reconcilePaidPeriod(stripe:Stripe,user:string) {
  const row:Checkout|null=await database().prepare(
    "SELECT * FROM career_checkout WHERE user_id=? AND state NOT IN ('expired','ended')"
  ).bind(user).first();
  check(row && row.price===priceId());
  let id=row.subscription;
  if(!id){
    check(row.checkout_id?.startsWith(proConfig().sessionPrefix));
    const session=await stripe.checkout.sessions.retrieve(row.checkout_id!);
    check(session.livemode===proConfig().live && session.mode==='subscription' && session.status==='complete' &&
      session.metadata?.site===site && session.metadata.token===row.token && session.client_reference_id===row.token);
    id=idOf(session.subscription)??null;
  }
  check(id);
  const sub=await stripe.subscriptions.retrieve(id);
  check(sub.id===id && sub.livemode===proConfig().live && sub.metadata.site===site && sub.metadata.token===row.token);
  if(sub.status!=='active' || !sub.latest_invoice){await syncSubscription(sub);return false;}
  const invoiceId=typeof sub.latest_invoice==='string'?sub.latest_invoice:sub.latest_invoice.id;
  check(invoiceId);
  const invoice=await stripe.invoices.retrieve(invoiceId);
  check(invoice.id===invoiceId);
  if(invoice.status!=='paid')return false;
  await confirmPayment(stripe,sub,invoice);
  return !!await database().prepare('SELECT 1 FROM career_active WHERE user_id=? AND invoice=?').bind(user,invoice.id).first();
}

export async function proEvent(stripe:Stripe,event:Stripe.Event):Promise<boolean>{
  if(!phaseThree())return false;
  check(event.livemode===proConfig().live);
  if(event.type==='checkout.session.completed'||event.type==='checkout.session.expired'){
    const session=event.data.object;
    if(session.mode!=='subscription'||session.metadata?.site!==site)return false;
    if(event.type==='checkout.session.expired')await database().prepare("UPDATE career_checkout SET state='expired' WHERE token=? AND checkout_id=? AND state='pending'").bind(session.metadata.token,session.id).run();
    return true;
  }
  if(event.type==='customer.subscription.updated'||event.type==='customer.subscription.deleted'||event.type==='customer.subscription.created'){
    const obj=event.data.object;
    if(obj.metadata.site!==site)return false;
    await syncSubscription(await stripe.subscriptions.retrieve(obj.id));
    return true;
  }
  if(event.type==='invoice.paid'||event.type==='invoice.payment_failed'){
    const invoice=event.data.object;
    const sid=idOf(invoice.parent?.subscription_details?.subscription);
    if(!sid || !invoice.id)return false;
    const sub=await stripe.subscriptions.retrieve(sid);
    if(sub.metadata.site!==site)return false;
    if(event.type==='invoice.payment_failed'){ await syncSubscription(sub);return true; }
    await confirmPayment(stripe,sub,invoice);
    return true;
  }
  if(event.type==='charge.dispute.closed'||event.type==='charge.dispute.created'){
    const dispute=await stripe.disputes.retrieve(event.data.object.id);
    check(dispute.livemode===proConfig().live);
    const ref=idOf(dispute.payment_intent);
    if(!ref)return false;
    const db=database();
    if(dispute.status==='won'){
      // Never clear a refund or a separate hold on a different payment.
      const charge=await stripe.charges.retrieve(idOf(dispute.charge)!);
      check(charge.livemode===proConfig().live && idOf(charge.payment_intent)===ref);
      if(!charge.refunded)await db.batch([
        db.prepare("DELETE FROM career_holds WHERE payment_ref=? AND reason='charge.dispute.created'").bind(ref),
        db.prepare(`UPDATE orders SET entitlement='active' WHERE entitlement='revoked' AND status='fulfilled'
          AND id IN (SELECT b.report_order FROM career_benefits b JOIN career_period p USING(invoice)
            WHERE p.payment_ref=? AND substr(b.report_order,1,9)='included_')
          AND changes()=1`).bind(ref)
      ]);
    }else await db.prepare("INSERT OR IGNORE INTO career_holds VALUES(?,'charge.dispute.created')").bind(ref).run();
    return !!await db.prepare('SELECT invoice FROM career_period WHERE payment_ref=?').bind(ref).first();
  }
  if(event.type==='charge.refunded'){
    const obj=event.data.object,ref=idOf(obj.payment_intent);
    if(!ref)return false;
    if(event.data.object.refunded){
      await database().prepare('INSERT INTO career_holds VALUES(?,?) ON CONFLICT(payment_ref) DO UPDATE SET reason=excluded.reason').bind(ref,event.type).run();
    }
    return !!await database().prepare('SELECT invoice FROM career_period WHERE payment_ref=?').bind(ref).first();
  }
  return false;
}
