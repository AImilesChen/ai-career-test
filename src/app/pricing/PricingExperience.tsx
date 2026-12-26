'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { useResultHistory } from '@/components/TaskFlow';
import { PlanArt, type MembershipAccess } from '@/components/resume/Membership';
import { purchaseAction } from '@/lib/continuation';
import { trackCareerEvent } from '@/lib/analytics';
import { plans, roles, scenario, rows, faq } from './content';

const loginUrl='/v1/auth/google/start?return_to=%2Fpricing%3Ffrom%3Dresume';
const account='/workspace?tab=membership';
const samples=[7,2,22];
const names=['Free matches','Full Report','Career Pro'];
type Panel='free'|'report'|'pro'|'reader'|'credit';
function Arrow({down=false}:{down?:boolean}) {
 return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={down?'M6 9l6 6 6-6':'M3 12h17m-7-7 7 7-7 7'}/></svg>;
}
function Rays(){return <svg viewBox="0 0 46 46" aria-hidden="true"><path d="m4 21 5-17m6 24L30 12m-5 27 16-6" stroke="#fa812e" strokeWidth="3.6"/></svg>}
function Mini({n}:{n:number}){
 if(n===0)return <Image unoptimized className="tinyScene" width={54} height={40} src="/home/research.webp" alt=""/>;
 if(n===1)return <span className="tinyPages"><Image unoptimized width={30} height={40} src="/sample/page-7.jpg" alt=""/></span>;
 return <svg className="editGraphic" viewBox="0 0 56 42" aria-hidden="true"><rect x="3" y="3" width="47" height="36" rx="4" fill="white" stroke="#9db9a3"/><path d="M11 12h26M11 18h16" stroke="#539079" strokeWidth="2.6"/><rect x="10" y="24" width="27" height="8" rx="2" fill="#c7dfbc" stroke="none"/><path d="m29 30 1-7L46 7q3-2 6 2l-17 19Z" fill="#ffa35f" stroke="#845338" strokeWidth="1.3"/><path d="m43 10 5 4" stroke="#845338"/></svg>
}
function Example({n}:{n:number}){
 const [role,setRole]=useState(0),[step,setStep]=useState(1);
 if(n===2)return <>
 <div className="demoLabel">Data analyst · Example</div>
 <div id="tools" role="group" aria-label="Application example">{['Scan','Edit','Interview'].map((label,i)=><button key={label} aria-pressed={step===i} onClick={()=>setStep(i)}>{label}</button>)}</div>
 <div id="jobDemo" aria-live="polite">
 {step===0?<><div className="miniTitle"><b>87<small>/100</small></b><span>Resume structure<small>3 of 4 required skills supported</small></span></div>
 {['SQL','Excel','Power BI','Python'].map((k,i)=><div className="skill" key={k}><b>{k}</b><span className={i===3?'amber':''}>{i===3?'Needs detail':'Supported'}</span></div>)}<p>Show what you built with Python if it was part of your work.</p></>:step===1?<><h3>Make your SQL work easier to spot</h3><div className="quote"><small>ORIGINAL</small><p>Reduced reporting time by 25% using SQL.</p></div><div className="quote mint"><small>SUGGESTED EDIT</small><p>Used <b>SQL</b> to cut reporting time by <b>25%</b>.</p></div><p>The tool comes first. The measured result stays the same.</p></>:<><div className="tag">Practice question</div><h3>How did you measure that 25% improvement?</h3><p>Describe the previous process, explain what your SQL query changed and compare time spent before and after.</p></>}
 </div></>;
 return <><div className="visualHead"><div><div className="tag">{n?'Sample report':'Sample match'}</div><h3>{n?<>Two close<br/>matches</>:<>Survey<br/>Researcher</>}</h3>{!n&&<div className="score">96<small>/100 fit score</small></div>}</div>
 <Image unoptimized src="/home/research.webp" width={240} height={152} alt="Survey researcher interviewing a participant"/></div>
 {n===1?<><div className="versus" role="group" aria-label="Choose a role">{['Survey Researcher','Operations Research Analyst'].map((title,i)=><button key={title} aria-pressed={role===i} onClick={()=>setRole(i)}>{title} <b>{i?93:96}<small>/100</small></b></button>)}</div>
 <div className="insight" aria-live="polite"><h4>{roles[role][0]}</h4><p>{roles[role][1]}</p></div></>:<>
 <div className="fit">{['Interests','Work style','Skills'].map((label,i)=><div key={label}>{label}<i><em style={{width:[98,92,93][i]+'%'}}/></i><b>{[98,92,93][i]}</b></div>)}</div>
 <div className="insight"><h4>Why it fits</h4><p>You enjoy finding patterns in people’s answers. Survey research lets you turn a question into evidence a team can use.</p></div></>}
 </>;
}

export function PricingExperience({assessmentId,fromResume}:{assessmentId?:string;fromResume:boolean}){
 const [selected,select]=useState(fromResume?2:1);
 const [status,setStatus]=useState<MembershipAccess|null>();
 const [panel,setPanel]=useState<Panel>(),[page,turn]=useState(0),[zoom,enlarge]=useState(false);
 const [busy,start]=useState(false),[error,fail]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 const history=useResultHistory(panel==='report');
 useEffect(()=>{
   const c=new AbortController();
   fetch('/v1/membership',{cache:'no-store',signal:c.signal}).then(async res=>{
     if(!res.ok)throw Error();
     const data=await res.json();
     if(!c.signal.aborted)setStatus(data.enabled?data:null);
   }).catch(()=>{if(!c.signal.aborted)setStatus(null)});
   return ()=>c.abort();
 },[]);
 const manage=status?.canManage||status?.active||status?.state==='pending';
 const credit=!!status?.upgrade&&!manage;
 const owned=status?.assessment&&(!assessmentId||assessmentId===status.assessment);
 const included=status?.active&&!status.assessment;
 const price=(i:number)=>i===2&&credit?'$10':plans[i].price;
 const term=(i:number)=>i===2&&credit?'first month':plans[i].term;
 const fine=(i:number)=>i===2&&credit?'After report credit · Then $19.99/month':plans[i].fine;
 const reportText=owned?'My Reports':included?'Use Included Report':'Get My Full Report';
 function open(k:Panel){
   fail('');turn(0);enlarge(false);setPanel(k);
   if(!dialog.current?.open)dialog.current?.showModal();
   if(dialog.current)dialog.current.scrollTop=0;
 }
 function begin(i:number){
   trackCareerEvent('pricing_cta_click',{plan:plans[i].key,placement:'pricing_card'});
   if((i===2&&manage)||(i===1&&(owned||included))){window.location.assign(i===1&&owned?'/workspace?tab=reports':account);return}
   open(i===0?'free':i===1?'report':'pro');
 }
 async function subscribe(){
   if(busy||!status?.signedIn||manage)return;
   start(true);fail('');
   try{
     const res=await fetch('/v1/membership',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'subscribe',upgrade:status.upgrade})});
     const data=await res.json();
     if(!res.ok||new URL(data.url).origin!=='https://checkout.stripe.com')throw Error();
     window.location.assign(data.url);
   }catch{fail('Checkout is unavailable. Check Membership before trying again.');start(false)}
 }
 function cta(i:number,primary=false){
   return <button className={'btn '+(primary||i===2?'':i===0?'outline':'pale')} onClick={()=>begin(i)}>
    {i===1?reportText:i===2&&manage?status?.active?'Manage Membership':'Check Payment Status':i===2&&credit?'Upgrade for $10':plans[i].button} <Arrow/></button>
 }
 const [label,title,detail,guide]=scenario[selected];
 const known=history?.results.find(r=>r.id===assessmentId);
 const items=known?[known]:history?.results||[];
 return <div className={'pricePage A'+(credit?' up':'')}>
 <section className="hero" id="plans"><div className="frame" id="first">
 <h1>Career Test &amp; Resume Tools <span className="under">Pricing<svg viewBox="0 0 255 20" preserveAspectRatio="none" aria-hidden="true"><path fill="#f47729" stroke="none" d="M3 13Q101 -10 246 10Q261 15 249 17Q114 3 5 19Q-1 19 3 13Z"/></svg></span></h1>
 <p className="lead">Start free, get a one-time career report or subscribe for monthly job search tools.</p>
 <div className="picker" role="group" aria-label="Choose a plan">{plans.map((p,i)=><button className="pick" key={p.key} aria-pressed={selected===i} onClick={()=>select(i)} aria-label={p.name+' '+price(i)+' '+term(i)}><b>{i===1?'Report':p.name}</b><span className="pr"><strong>{price(i)}</strong></span></button>)}</div>
 <div className="cards" data-sel={selected}>{plans.map((p,i)=><article key={p.key} className={'plan '+p.key} data-i={i}>
 {i===2&&<Rays/>}<div className="heading"><div><h2>{p.name}</h2><p>{p.line}</p></div><div className="art"><PlanArt kind={i===0?'free':i===1?'report':'pro'}/></div></div>
 <div className="pr"><strong>{price(i)}</strong><span>{term(i)}</span></div>{cta(i)}<small>{fine(i)}</small>
 <ul className="points">{p.features.map(t=><li key={t}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 5 5L20 5"/></svg><span>{t}</span></li>)}</ul>
 <a className="sampleLink" href="#experience" onClick={()=>select(i)}><Mini n={i}/><span>{['See a sample match','Preview the report','See a resume edit'][i]}</span><Arrow/></a>
 </article>)}</div>
 <div className="trust"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>{process.env.NEXT_PUBLIC_PRO_TEST==='1'?'Stripe sandbox · Test only':'USD · Tax included · Secure checkout with Stripe'}<i/><a href="#compare">Compare all features ↓</a></div>
 </div></section>
 <section id="experience" className="band"><div className="inner"><div className="center"><div className="eyebrow">Product previews</div><h2>See what each plan gives you</h2></div>
 <div className="examples" role="group" aria-label="Choose a product preview">{names.map((t,i)=><button key={t} aria-pressed={i===selected} onClick={()=>select(i)}>{i===0?<>Free<span> matches</span></>:i===1?<><span>Full </span>Report</>:t}</button>)}</div>
 <div id="showcase"><div className="story"><div className="eyebrow">{label}</div><h2>{title}</h2><p>{detail}</p></div>
 <div id="proofBox"><Rays/><div className="proof"><Example n={selected}/></div></div>
 <div className="storyEnd"><p>{guide}</p><div className="actions">{cta(selected,true)}
 {selected===1?<button className="link" onClick={()=>open('reader')}>Read 3 sample pages</button>:selected===0?<Link prefetch={false} className="link" href="/ats-resume-checker">Check my resume</Link>:<a className="link" href="#compare">Check limits ↓</a>}</div><small>{price(selected)} {term(selected)} · {fine(selected)}</small></div></div>
 </div></section>

 <section id="compare" className="band"><div className="inner">
 <div className="center"><div className="eyebrow">Side by side</div><h2>Compare plans and features</h2><p>Check what’s included, how often your credits reset and what you pay today.</p></div>
 <div className="matrix"><table><thead><tr><th>Features</th><th>Free</th><th>Full Report</th><th>Career Pro</th></tr></thead>
 <tbody>{rows.map(([k,...v])=><tr key={k}><th scope="row">{k}</th>{v.map((x,i)=><td key={i}>{x}</td>)}</tr>)}</tbody></table></div>
 <p className="caption">* Your guest scan counts toward five free scans per calendar month. The free allowance resets on the first day of each month (UTC). Pro scans, edits and coaching reset each paid period. Unused monthly credits expire. To use the included report, job feed and coaching, link a completed test in Membership.</p>
 <div className="credit"><div><h3>{manage?'Your Career Pro membership':'Already paid $9.99 for a report?'}</h3><p>{manage?'See your current plan, payment status and renewal options in Membership.':'If you upgrade with the same account within 30 days and qualify, we apply your $9.99 report payment toward the $19.99 first month. Pay the $10 difference today, then $19.99 monthly until canceled. Your report stays linked. Coaching sessions already used count toward your first month.'}</p></div>
 {manage?<a className="btn outline" href={account}>Membership</a>:<button className="btn outline" onClick={()=>open('credit')}>Check My Upgrade <Arrow/></button>}</div></div></section>
 <section id="faq" className="band"><div className="inner faqgrid"><div><div className="eyebrow">Before you decide</div><h2>Pricing questions</h2><p>Questions about a previous purchase?</p><Link prefetch={false} className="link" href="/support">Contact support ↗</Link></div>
 <div id="questions">{faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a} {q.includes('refund')&&<Link prefetch={false} href="/refund-policy">Refund policy</Link>}</p></details>)}</div></div></section>
 <section className="last center"><h2>Which plan fits your next step?</h2><p>Start with a free test or choose a plan when you’re ready.</p><div className="actions"><a href="#plans" className="btn">Choose My Plan <Arrow/></a><button className="link" onClick={()=>open('free')}>Start free</button></div></section>
 <dialog ref={dialog} className={panel==='reader'?'zoom':''} aria-label="Plan and preview details" onClose={()=>setPanel(undefined)}>
 <button className="close" aria-label="Close" onClick={()=>dialog.current?.close()}>×</button>
 {panel==='reader'&&<>
 <div className="reader"><div className="pager"><button id="prev" aria-label="Previous page" onClick={()=>{turn((page+2)%3);enlarge(false)}}><Arrow/></button>Sample {page+1} of 3<button aria-label="Next page" onClick={()=>{turn((page+1)%3);enlarge(false)}}><Arrow/></button></div></div>
 <div className="pageWell" key={page}><button id="magnify" aria-pressed={zoom} onClick={()=>enlarge(!zoom)}><Image unoptimized width={800} height={1130} alt={['Survey Researcher profile','Top career matches','Choosing between directions'][page]} src={'/sample/page-'+samples[page]+'.jpg'}/></button></div>
 <button className="zoomHint" onClick={()=>enlarge(!zoom)}>{zoom?'Fit to screen':'Tap to enlarge'}</button>
 <div className="readerFooter"><Link prefetch={false} className="link" href="/report/sample">View full sample ↗</Link>{cta(1,true)}</div></>}
 {panel==='free'&&<><h2>Where would you like to start?</h2><p>Choose a free career test or check your resume against a job description.</p><Link prefetch={false} className="btn" href="/test">Find My Career Matches</Link><Link prefetch={false} className="btn outline" href="/ats-resume-checker">Check My Resume</Link></>}
 {panel==='report'&&<><h2>Get your full report</h2><p>$9.99 once, tax included. Choose a completed test or take the free test first.</p>
 {history===undefined?<p role="status">Looking for previous results…</p>:history===null?<p role="alert">We couldn’t check your results. Visit My reports before buying again.</p>:items.map(item=>{
 const action=purchaseAction(item,'report');
 return <a className="resultChoice" key={item.id} href={action?.href||'/checkout?plan=report&assessment_id='+encodeURIComponent(item.id)}>{item.title} · {new Date(item.date).toLocaleDateString('en-US')}<small>{action?.label||'Review my order'} →</small></a>})}
 <Link prefetch={false} className="btn" href="/test?plan=report&fresh=1">Take the Free Test</Link>
 <a className="link" href={history?.signedIn?'/workspace?tab=reports':'/v1/auth/google/start?return_to=%2Fpricing'}>{history?.signedIn?'My reports':'Sign in to find my results'}</a></>}
 {(panel==='credit'||panel==='pro')&&<>
 <h2>{panel==='credit'?'Report credit':'Career Pro'}</h2>
 {status===undefined?<p role="status">Checking membership…</p>:!status?<p role="alert">We couldn’t check your membership. <a className="link" href={account}>Check billing</a></p>:manage?<a className="btn" href={account}>Manage membership</a>:!status.signedIn?<><p>Sign in to check your report credit and manage your subscription. No career test is required to subscribe.</p><div className="receipt"><b>Monthly subscription</b><strong>$19.99</strong></div><a className="btn" href={loginUrl}>Continue with Google</a><small>Renews monthly until canceled. Signing in won’t charge you.</small></>:<>
 {panel==='credit'&&!credit&&<p>No eligible report credit was found. The standard monthly price applies.</p>}
 <div className="receipt"><b>Monthly subscription</b><b>$19.99</b></div>
 {credit&&<div className="receipt"><span>Report payment applied</span><b>−$9.99</b></div>}
 <p>Renews at $19.99 per month until canceled. Cancel in Membership to stop the next renewal.</p>
 <div className="receipt"><b>Today · USD incl. tax</b><strong>{credit?'$10.00':'$19.99'}</strong></div>
 <button className="btn" disabled={busy} onClick={subscribe}>{busy?'Opening checkout…':'Continue to Stripe'}</button>
 {error&&<div role="alert" className="notice">{error} <a className="link" href={account}>Membership</a></div>}</>}</>}
 </dialog>
 </div>
}

