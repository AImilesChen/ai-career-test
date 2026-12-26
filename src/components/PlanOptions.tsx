'use client';

import { useState } from 'react';
import { TrackedLink } from './TrackedLink';
import { Membership, PlanArt, Benefits, type MembershipAccess } from './resume/Membership';

const options = [
  { id: 'free', label: 'Free', name: 'Free', price: '$0', period: 'always free',
    intro: 'Find your best matches.',
    features: ['40 questions and 5 top matches', '1 guest resume scan', '5 scans a month with sign-in, including your guest scan', '1 recheck per original scan'] },
  { id: 'report', label: 'Report', name: 'Full Career Report', price: '$9.99', period: 'one time',
    intro: 'Understand your results.',
    features: ['Personalized report with PDF', '30-day career growth plan', '5 career coaching sessions', 'Job feed for your matches'] },
] as const;

export function PlanOptions({assessmentId}:{assessmentId?:string}) {
  const [selected,choose]=useState(assessmentId?'report':'pro');
  const [access,setAccess]=useState<MembershipAccess>();
  const upgrade=access?.upgrade&&!access.active&&!access.canManage;
  return <>
    <div className="plan-switch" role="group" aria-label="Choose a plan to view">
      {[...options,{id:'pro',label:'Career Pro',price:upgrade?'$10':'$19.99'}].map(({id,label,price})=>
        <button type="button" key={id} aria-pressed={selected===id} onClick={()=>choose(id)}>
          {label}<strong>{price}{id==='pro'?upgrade?' first mo':'/mo':''}</strong>
        </button>)}
    </div>
    <section className="plan-grid" aria-label="Compare plans" data-selected={selected}>
      {options.map(({id,name,price,period,intro,features})=>{
        const included=id==='report'&&access?.active&&(!access.assessment||access.assessment===assessmentId);
        const href=id==='free'?'/test':included?'/workspace?tab=membership':assessmentId?'/checkout?plan=report&assessment_id='+encodeURIComponent(assessmentId):'/test?plan=report';
        return <article className={'plan-card plan-'+id} key={id}>
          <PlanArt kind={id}/>
          <h2>{name}</h2>
          <p className="plan-intro">{intro}</p>
          <p className="plan-cost"><strong>{price}</strong> {period}</p>
          <Benefits items={features}/>
          <TrackedLink className="plan-action secondary" href={href} analyticsEvent="pricing_cta_click" analyticsProperties={{plan:id,destination:href,placement:'pricing_card'}}>
            {id==='free'?'Start free career test':included?'Use included report':assessmentId?'Get my report':'Take the test first'}
          </TrackedLink>
        </article>;
      })}
      <Membership card onAccess={setAccess}/>
    </section>
  </>;
}
