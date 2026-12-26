'use client';
import { useRef,useState } from 'react';
import { resumeApi,type ResumeScan,validateResumeFile } from '@/lib/resume-api';
import Link from 'next/link';
import { Membership } from './Membership';

export function FreeReview({scan,paid}:{scan:ResumeScan;paid:boolean}){
  const [job,setJob]=useState(''), [busy,setBusy]=useState(''), [error,setError]=useState('');
  const [file,setFile]=useState<File>();
  const key=useRef(''), lock=useRef(false);
  const facts=scan.structure;
  const attached=scan.jobDescriptionStatus==='AVAILABLE';
  const canAttach=!attached && !scan.recheck?.child && scan.status==='no_jd_result';
  const steps=scan.recheck?.left||0;
  async function start(kind:'job'|'revision'){
    if(lock.current)return;
    lock.current=true;
    setError('');setBusy(kind);
    try{
      key.current ||= crypto.randomUUID();
      if(kind==='job'){
        await resumeApi.addJobDescription(scan.id,job,key.current);
        window.location.replace('/ats-resume-checker/scan/'+encodeURIComponent(scan.id)+'?compared=1#resume-evidence-map');
      }else if(file){
        const next=await resumeApi.createScan(file,'',key.current,scan.id);
        window.location.assign('/ats-resume-checker/scan/'+encodeURIComponent(next.id));
      }
    }catch(e){
      setError(e instanceof Error?e.message:'Could not finish. Please try again.');
      lock.current=false;setBusy('');
    }
  }
  const prev=scan.recheck?.previous;
  const metrics=facts && [
    ['Sections',facts.sections.length*8,facts.sections.join(' · ')||'No standard headings found', 'Use clear headings for the sections you actually need.'],
    ['Email',facts.email?8:0,facts.email?'Detected':'Not detected',facts.email?'Confirm the address is current.':'Put your email in the main text, outside images and headers.'],
    ['Bullet points',Math.min(12,2*facts.bullets),String(facts.bullets)+' detected',facts.bullets<6?'Break a dense role description into short bullets. Start each with what you did.':'Keep the strongest accomplishment first for each role.'],
    ['Results',Math.min(12,4*facts.numbers),String(facts.numbers)+' numeric signals',facts.numbers<3?'Where you have evidence, add a before-and-after result. Never invent figures.':'Explain what changed, over what period and how you contributed.']
  ] as const;
  return <div className="scanNext" id="sample">
    {typeof prev==='number' && <p className="compare"><b>Structure · {prev} → {scan.diagnosticScore}</b>　{prev===scan.diagnosticScore?'No score change. Review the details below.':'Compared with your original scan.'}</p>}
    {facts && metrics && <section>
      <h2>How you scored {scan.diagnosticScore}</h2>
      <p>35 starting points plus the checks below, capped at 100. This measures structure, not your chances of getting hired.</p>
      <div className="auditGrid">{metrics.map(([name,points,detail,advice])=>
        <article key={name}><strong>{name}<span>+{points}</span></strong><b>{detail}</b><p>{advice}</p></article>)}</div>
    </section>}
    {canAttach && <section id="compare-job" className="compare">
      <h2>Compare with a job</h2>
      <p>Paste the responsibilities and qualifications. The first comparison is free and stays linked to this scan.</p>
      <textarea maxLength={50000} value={job} onChange={e=>{key.current='';setJob(e.target.value)}} aria-label="Job description" placeholder="Paste the job description here" rows={5} disabled={!!busy}/>
      <button className="cta" disabled={!job.trim()||!!busy} onClick={()=>void start('job')}>{busy==='job'?'Comparing…':'Compare skills for free →'}</button>
    </section>}
    {steps>0 && <section id="revision">
      <h2>Check your changes</h2>
      <p>Upload a revised copy of this resume{attached?' for the same job':''}. {steps} {steps===1?'recheck':'rechecks'} left. No new scan credit needed.</p>
      <label className="filePick">{file?.name || 'Choose revised PDF or DOCX'}<input type="file" disabled={!!busy} accept=".docx,.pdf" className="sr-only" onChange={e=>{key.current='';const f=e.target.files?.[0];const msg=f?validateResumeFile(f):'';setError(msg||'');setFile(msg?undefined:f)}}/></label>
      {file && <button className="cta" disabled={!!busy} onClick={()=>void start('revision')}>{busy==='revision'?'Checking…':'Recheck now'}</button>}
    </section>}
    {!steps && <p>{scan.recheck?.child?'This is a recheck.':'No rechecks left on this scan.'} <Link href="/ats-resume-checker">Check another resume</Link></p>}
    {error && <p role="alert">{error}</p>}
    {!paid && attached && <Membership scan={scan.id}/>}
  </div>;
}