'use client';
import { onBuilderPurchase } from '../builder/return';

import { useEffect,useState } from 'react';
import Link from 'next/link';
import { Icon } from '../home/Icon';
import './membership.css';
import {ScanIcon} from './ScanIcon';

export type MembershipAccess={enabled:boolean;signedIn:boolean;active:boolean;until:number;cancel:boolean;state?:string;
  scans:number;edits:number;canManage:boolean;assessment?:string;upgrade?:string;scan?:string;
  choices?:Array<{id:string;date:string;title:string}>};
const endpoint='/v1/membership';
export function PlanArt({kind}:{kind:'free'|'report'|'pro'}) {
  return <svg className="plan-art" viewBox="0 0 100 72" fill="none" aria-hidden="true" stroke="#0c5942" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
    <ellipse cx="49" cy="63" rx="38" ry="4" stroke="none" fill="#d7e7cc"/>
    {kind==='free'?<>
      <circle cx="33" cy="18" r="9" fill="#ff9a4f" stroke="none"/>
      <path d="M48 51Q43 25 73 11Q77 39 49 42M47 49Q39 27 18 32Q23 52 47 49" fill="#91c584"/>
      <path d="M61 26Q46 42 48 58M33 41L46 49"/>
      <path d="M25 62Q49 44 72 62Z" fill="#f9c582"/>
    </>:kind==='report'?<>
      <g transform="rotate(-9 49 38)">
        <rect x="24" y="13" width="39" height="47" rx="4" fill="#aad2ac"/>
      </g>
      <g transform="rotate(7 55 36)">
        <rect x="34" y="8" width="39" height="50" rx="4" fill="#fffdf5"/>
        <circle cx="45" cy="19" r="4" fill="#fa883c" stroke="none"/>
        <path d="M54 18H65M54 23H61M42 31H63M42 38H60M42 45H54"/>
      </g>
      <circle cx="70" cy="51" r="11" fill="#00724f" stroke="none"/><path stroke="white" d="m65 51 4 4 6-8"/>
    </>:<>
      <circle cx="34" cy="31" r="15" fill="#ff994b" stroke="none"/>
      <path d="M9 60L32 32L59 60Z" fill="#c1dfb0"/>
      <path d="M29 61L59 23L90 61Z" fill="#81bd91"/>
      <path d="M48 37L59 23L71 38L63 36L58 41L54 36Z" fill="#fffdf6"/>
      <path d="M59 25V4L79 10L59 16" fill="#ff8431"/>
      <path stroke="#ff8431" d="M17 16L12 12M28 10L27 5M11 26L5 24"/>
    </>}
  </svg>;
}

export function Benefits({items}:{items:readonly string[]}) {
  return <ul className="plan-list">{items.map(item=><li key={item}><Icon name="CheckCircle"/>{item}</li>)}</ul>;
}

const features=['20 AI edits per month','Targeted resume rewrites','Interview practice','Resume & cover letter builders','1 report per account, 5 coaching sessions a month'];
const managePath='/workspace?tab=membership';
export function Membership({scan,review=false,card=false,compact=false,onAccess}:{scan?:string;review?:boolean;card?:boolean;compact?:boolean;onAccess?:(value:MembershipAccess)=>void}){
  const [order,reviewOrder]=useState(false);
  const [attempt,retry]=useState(0);
  const [confirm,ask]=useState<'cancel'|'resume'>();
  const [data,set]=useState<MembershipAccess>(),[error,setError]=useState(''),[busy,start]=useState(false),[choice,choose]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    const options = { cache: 'no-store' as const, signal: controller.signal };
    const load = async (): Promise<MembershipAccess> => {
      const res = await fetch(endpoint,options);
      if (!res.ok) throw Error();
      return res.json();
    };
    void (async()=>{
      let status = await load();
      if (!status.enabled) throw Error();
      const returned = new URLSearchParams(window.location.search).get('checkout')==='return';
      if (status.signedIn && !status.active && (status.canManage || (returned && status.state==='pending'))) {
        const update = await fetch(endpoint,{...options,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'reconcile'})});
        if(update.ok)status=await load();
      }
      if(!controller.signal.aborted && returned && status.active)onBuilderPurchase();
      if(!controller.signal.aborted){set(status);onAccess?.(status)}
    })().catch(()=>{if(!controller.signal.aborted)setError('Membership details are temporarily unavailable.')});
    return ()=>controller.abort();
  },[attempt,onAccess]);
  async function run(action:string){
    if(busy)return;
    start(true);setError('');ask(undefined);
    try{
      const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,scan:data?.state==='pending'?data.scan:scan,upgrade:data?.upgrade,assessment:choice})});
      const result=await res.json();
      if(!res.ok)throw Error(result.error||'Please refresh and try again.');
      if(result.url){
        const u=new URL(result.url);
        if(!['https://checkout.stripe.com','https://billing.stripe.com'].includes(u.origin))throw Error('Unverified payment link.');
        window.location.assign(u.href);
      }else window.location.reload();
    }catch(e){setError(e instanceof Error?e.message:'Please retry.');start(false)}
  }
  const back=scan?'/ats-resume-checker/scan/'+encodeURIComponent(scan):card?'/pricing':managePath;
  const action=(a:string,label:string,style='')=><button type="button" className={'plan-action '+style} disabled={busy} onClick={()=>void run(a)}>{label}</button>;
  const active=data?.active, pending=data?.state==='pending', upgrade=data?.upgrade&&!active&&!data.canManage;
  const until=data?.until?new Date(data.until*1000).toLocaleDateString('en-US',{dateStyle:'medium',timeZone:'UTC'})+' UTC':'';
  const tools=data?.canManage||pending;
  const problem=<p className="plan-error" role="alert">{error} {!data&&<button type="button" onClick={()=>{setError('');retry(n=>n+1)}}>Try again</button>}</p>;
  const checkout=!data ? error?problem:<p role="status">Checking membership…</p> :
    active || (tools && (compact||card)) ? <Link className="plan-action" href={managePath}>{active?'Manage membership':'Check payment status'} <Icon name="ArrowRight"/></Link> :
    data.signedIn? action('subscribe',pending?'Resume checkout':upgrade?'Subscribe · $10 today':'Subscribe · $19.99/month'):
      <a className="plan-action proLogin" href={'/v1/auth/google/start?return_to='+encodeURIComponent(back)}>Sign in to subscribe <Icon name="ArrowRight"/></a>;
  const feedback=busy?<p role="status">Please wait…</p>:data&&error?problem:null;
  const price=<p className="plan-cost"><strong>{upgrade?'$10':'$19.99'}</strong> {upgrade?'first month':'/ month'}</p>;
  const terms=<p className="plan-terms">{upgrade?'Then $19.99/month. ':''}Renews monthly until canceled.</p>;
  if(review){
    if(!data)return checkout;
    if(active||tools)return <section className="plan"><h2>{active?'Career Pro':'Check payment status'}</h2><Link className="primary" href={managePath}>Manage membership</Link></section>;
    return <section className="plan">
      {!order&&<PlanArt kind="pro"/>}
      <h2>{order?'Review order':'Career Pro'}</h2>
      {order?<div className="receipt">
        <div>Career Pro · monthly <b>$19.99</b></div>
        {upgrade&&<div>Report credit <b>−$9.99</b></div>}
        <div>Total today <b>{upgrade?'$10':'$19.99'}</b></div>
      </div>:<><div className="price">{upgrade?'$10':'$19.99'}<span>{upgrade?' first month':' / month'}</span></div>
      {upgrade&&<p className="credit">$9.99 report credit applied</p>}</>}
      <p>USD, tax included. Renews {upgrade?'at $19.99 ':''}monthly until canceled.</p>
      {!order&&<><div className="figures"><div><b>20</b>AI edits / month</div><div><b>5</b>coaching sessions / month</div><div><b>1</b>report / account</div></div>
      <details><summary>More benefits <ScanIcon name="ChevronDown"/></summary><p>Build resumes and cover letters, practice interviews and export your application documents.</p></details></>}
      {order?<button className="primary" disabled={busy} onClick={()=>void run('subscribe')}>{busy?'Please wait…':'Continue to payment'} <Icon name="ArrowRight"/></button>:data.signedIn?<button className="primary" onClick={()=>reviewOrder(true)}>Review order <Icon name="ArrowRight"/></button>:<a className="primary" href={'/v1/auth/google/start?return_to='+encodeURIComponent(back)}>Sign in to continue <Icon name="ArrowRight"/></a>}
      {error&&feedback}
      <button className="quiet" disabled={busy} onClick={e=>order?reviewOrder(false):e.currentTarget.closest('dialog')?.close()}>{order?'Back':'Keep my free results'}</button>
    </section>
  }
  if(card)return <article id="career-pro" className="plan-card plan-pro proPanel">
    <PlanArt kind="pro"/>
    <h2>Career Pro</h2>
    <p className="plan-intro">{active?'Your current membership':'Tailor each application.'}</p>
    {price}
    <Benefits items={features}/>
    {active?<p className="plan-terms">{data.cancel?'Access ends':'Renews'} {until}</p>:terms}
    {checkout}{feedback}
  </article>;

  if(compact&&!data)return error?<div className="proPanel">{problem}</div>:null;
  if(compact)return <section id="career-pro" className="proPanel pro-small">
    <div>
      <strong>{active?'Career Pro':tools?'Check your subscription':upgrade?'Career Pro · $10 first month':'Career Pro · $19.99/month'}</strong>
      <p>{active?data.cancel?'Access ends '+until:'Renews '+until:tools?'Review your latest checkout before starting a new one.':upgrade?'Your report credit applies. Then $19.99/month until canceled.':'20 AI edits per month. Renews until canceled.'}</p>
    </div>
    <Link className="plan-action secondary" href={managePath}>{active||tools?'Manage membership':'View membership'} <Icon name="ArrowRight"/></Link>
  </section>;

  return <section id="career-pro" className="proPanel pro-account" aria-label="Career Pro">
    <div className="pro-top"><h2>Career Pro</h2><span>{active?data.cancel?'Ends this period':'Active':tools?'Payment verification':'Monthly plan'}</span></div>
    {active ? <>
      <p>{data.cancel?'Access ends ':'$19.99 billed monthly · Next payment '}{until}</p>
      <div className="pro-meters">
        {([['AI edits',data.edits,20]] as const).map(([label,count,max])=>
          <div key={label}><strong>{count} <small>/ {max}</small></strong>{label} left
            <progress aria-label={label+' left'} value={count} max={max}/></div>)}
      </div>
      <div className="pro-claim">
        {data.assessment?<Link href={'/results/'+encodeURIComponent(data.assessment)}>View my linked career test →</Link>:data.choices?.length?
          <><label>Choose a test for your included report<select disabled={busy} value={choice} onChange={e=>choose(e.target.value)}><option value="">Select a career test</option>{data.choices.map(x=><option key={x.id} value={x.id}>{x.title} · {x.date.slice(0,10)}</option>)}</select></label>
          {choice&&action('claim','Link this test permanently','secondary')}</>:<Link href="/test">Take a career test for my included report →</Link>}
      </div>
      <div className="pro-buttons">
        {data.canManage&&action('manage','Manage billing')}
        {!confirm&&<button className="pro-text" type="button" disabled={busy} onClick={()=>ask(data.cancel?'resume':'cancel')}>{data.cancel?'Resume renewal':'Cancel at period end'}</button>}
      </div>
      {confirm&&<div className="pro-confirm" role="group" aria-label="Confirm renewal change">
        <p>{confirm==='cancel'?'Your access will end on '+until+'. You won’t be billed again.':'Billing will resume at $19.99 per month on '+until+'.'}</p>
        <div className="pro-buttons">{action(confirm,confirm==='cancel'?'Confirm cancellation':'Confirm $19.99/month','secondary')}
        <button type="button" className="pro-text" disabled={busy} onClick={()=>ask(undefined)}>Go back</button></div>
      </div>}
    </>:tools?<>
      <p>{pending?'You have an unfinished checkout. If you already paid, check your payment status first.':'We’re waiting for payment confirmation. No new credits have been issued.'}</p>
      {pending&&<p>{upgrade?'$10 today, then ':''}$19.99/month until canceled.</p>}
      <div className="pro-buttons">{action('reconcile','Check payment status')}
        {data.canManage&&action('manage','Manage billing','secondary')}
        {pending&&<>{action('subscribe','Resume checkout','secondary')}{action('abandon','Cancel pending checkout','secondary')}</>}
      </div>
    </>:<>
      {price}{terms}
      <Benefits items={scan?features.slice(0,3):features}/>
      <div className="pro-buttons">{checkout}<Link className="pro-text" href="/pricing">Compare plans</Link></div>
    </>}
    {feedback}
    <small className="pro-note">{process.env.NEXT_PUBLIC_PRO_TEST==='1'?'Stripe sandbox · Test only · AI generation off':'USD · Tax included · Secure checkout with Stripe'}</small>
  </section>;
}
