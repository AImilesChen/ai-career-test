// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { PDFDocument } from 'pdf-lib';
import { extractText } from 'unpdf';
import { drainPaidReports, deliverPaidReport } from '@/lib/server/report-dispatch';
import { triggerFulfillment } from '@/lib/server/stripe';
import { score } from '@/lib/questions';
import { score as oldScore } from '@/lib/legacy-questions';
import occupations from '@/lib/occupation-index.json';
import { buildReportPrompt, parseReport, profileFields, relatedWork, reportContext, roleFields } from '@/lib/server/career-report';
import { createReportPdf } from '@/lib/server/career-report-pdf';
import { anonymousAssessmentData, createReportDownloadResponse, generateReportContent, getReportJob, processReportJob, retryReportJob } from '@/lib/server/reports';

const environment = vi.hoisted(() => ({ DEEPSEEK_API_KEY: 'offline-fixture', DB: {}, REPORTS_BUCKET: {} }));
vi.mock('@/lib/server/env', () => ({ env: () => environment }));
const answers = Object.fromEntries([2,4,1,2,2,4,2,3,4,4,4,4,5,4,4,2,5,5,5,4,4,2,2,2,4,2,3,5,2,2,1,4,5,3,4,5,4,5,3,4].map((n,i)=>[i+1,n]));
const current=score(answers);
const row = { result_json: JSON.stringify(current), algorithm_version:current.algorithmVersion, data_version:current.dataVersion };
const sample=anonymousAssessmentData(row);
const context=reportContext(sample);
function mockResult(count=5) {
  const block=(fields:object,index:number)=>Object.fromEntries(Object.keys(fields).map(key=>[key,
    'Offline example '+index+' for '+key+'. Compare the daily responsibilities and the evidence a decision would require before choosing a direction.']));
  return {
    profile:block(profileFields,0),
    roles:Object.fromEntries(Array.from({length:count},(_,i)=>['role'+(i+1),block(roleFields,i+1)])),
  };
}
const response=(body=JSON.stringify(mockResult()),end='stop')=>Response.json({choices:[{finish_reason:end,message:{content:body}}]});
const databases: DatabaseSync[]=[];
afterEach(()=>{vi.unstubAllGlobals();for(const db of databases.splice(0)) db.close();});
function local() {
  const db=new DatabaseSync(':memory:');
  databases.push(db);
  db.exec(`
    CREATE TABLE orders (id, assessment_id, plan, status, entitlement, checkout_session_id, fulfilled_at, updated_at);
    CREATE TABLE assessments (id, totals, strongest, matches, result_json, algorithm_version, data_version);
    CREATE TABLE report_jobs (id,assessment_id,order_id UNIQUE,status,message,r2_key,updated_at,attempt_count DEFAULT 0,created_at);
    INSERT INTO orders VALUES ('o','a','report','paid','active','cs',NULL,NULL);
    INSERT INTO report_jobs VALUES ('j','a','o','queued',NULL,NULL,NULL,0,NULL);
  `);
  db.prepare("INSERT INTO assessments VALUES ('a',NULL,NULL,NULL,?,?,?)").run(row.result_json,row.algorithm_version,row.data_version);
  environment.DB={ prepare:(sql:string)=>({bind:(...args:SQLInputValue[])=>({
    first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)}),run:()=>({meta:db.prepare(sql).run(...args)}),
  })})};
  const put=vi.fn(async (key:string,data:Uint8Array)=>({key,data}));
  const remove=vi.fn();
  environment.REPORTS_BUCKET={put,delete:remove};
  const provider=vi.fn<(url:string,init:RequestInit)=>Promise<Response>>(async ()=>response());
  vi.stubGlobal('fetch',provider);
  return {db,put,remove,provider};
}

describe('paid report content',()=>{
  it('uses saved ranking and catalog facts, with distinct unranked alternatives',()=>{
    const prompt=buildReportPrompt(context);
    expect(context.roles.map(r=>r.scores.matchScore)).toEqual([96,93,89,89,88]);
    expect(prompt).toContain('Plan, develop, or conduct surveys');
    expect(prompt).toContain('65%');
    expect(prompt).not.toContain('one-sentence');
    const options=relatedWork(context).flat();
    expect(new Set([...options,...context.roles].map(r=>r.code)).size).toBe(15);
    expect(options.map(r=>r.title)).toContain('Social Science Research Assistants');
  });
  it('resolves every occupation from the catalog and ignores untrusted summaries',()=>{
    for (const entry of occupations) {
      const example={...current,careerMatches:[{title:entry.title,description:'do not send this'},...current.careerMatches.filter(r=>r.title!==entry.title).slice(0,4)]};
      const ctx=reportContext(anonymousAssessmentData({...row,result_json:JSON.stringify(example)}));
      expect(ctx.roles[0].summary).toBe(entry.summary);
      expect(ctx.roles[0].code).toBe(entry.code);
    }
  });
  it('supports both historical snapshots and older summaries without scoring them again',async()=>{
    const historic=oldScore(answers);
    const before=reportContext(anonymousAssessmentData({result_json:JSON.stringify(historic),algorithm_version:historic.algorithmVersion}));
    expect(before.roles.map(r=>r.title)).toEqual(historic.matches);
    expect(before.roles[0].scores.valuesFit).toBe(historic.careerMatches[0].valuesFit);
    const older=reportContext(anonymousAssessmentData({matches:JSON.stringify(historic.matches),totals:'{"skills":75}'}));
    expect(older.sparse).toBe(true);
    expect(older.roles.every(r=>!Object.keys(r.scores).length)).toBe(true);
    expect(buildReportPrompt(older)).not.toContain('65%');
    const bytes=await createReportPdf(older,parseReport(JSON.stringify(mockResult()),older));
    const pdf=await extractText(bytes,{mergePages:true});
    expect(pdf.text).toContain('Original assessment');
    expect(pdf.text).not.toMatch(/878 occupations|Saved fit|undefined|worksheet/);
    expect(pdf.totalPages).toBeGreaterThanOrEqual(10);
  });
  it('suppresses rankings for undifferentiated answers, even with stray scores',async()=>{
    const flat=score(Object.fromEntries(Object.keys(answers).map(k=>[k,3])));
    flat.careerMatches[0].matchScore=99;
    const ctx=reportContext(anonymousAssessmentData({...row,result_json:JSON.stringify(flat)}));
    expect(ctx.limited).toBe(true);
    expect(buildReportPrompt(ctx)).not.toContain('matchScore');
    const model=mockResult();
    const bytes=await createReportPdf(ctx,parseReport(JSON.stringify(model),ctx));
    const pdf=await extractText(bytes,{mergePages:true});
    expect(pdf.text).toContain('unranked');
    expect(pdf.text).not.toMatch(/Overall fit|Saved fit|Related occupations|Career profile|99 \/ 100/);
    model.profile.decision='Your best match is the first one. '+model.profile.decision;
    expect(()=>parseReport(JSON.stringify(model),ctx)).toThrow('report_invalid_paragraph');
  });
  it('keeps the longest occupational titles readable and complete',async()=>{
    const longest=[...occupations].sort((a,b)=>b.title.length-a.title.length).slice(0,5);
    const ctx=reportContext(anonymousAssessmentData({...row,result_json:JSON.stringify({careerMatches:longest})}));
    const bytes=await createReportPdf(ctx,parseReport(JSON.stringify(mockResult()),ctx));
    const {text}=await extractText(bytes,{mergePages:true});
    for(const r of longest) expect(text.replace(/\s+/g,' ')).toContain(r.title);
  });
  it('does not silently substitute sample occupations for missing ones',()=>{
    expect(()=>reportContext(anonymousAssessmentData({matches:'["not a career"]'}))).toThrow('report_incomplete');
    expect(()=>parseReport(JSON.stringify(mockResult(4)),context)).toThrow('report_role_count');
  });
  it('rejects repeated content, unsupported assumptions and missing sections',()=>{
    const bad=mockResult();
    bad.roles.role1.filter=bad.roles.role1.work;
    expect(()=>parseReport(JSON.stringify(bad),context)).toThrow('report_repeated_content');
    bad.roles.role1.filter='Ask your mentor to review the first project you completed together at work.';
    expect(()=>parseReport(JSON.stringify(bad),context)).toThrow('report_invalid_paragraph');
    delete bad.roles.role1.filter;
    expect(()=>parseReport(JSON.stringify(bad),context)).toThrow('report_missing_section');
  });
});

describe('paid report delivery without external services',()=>{
  it('claims once, generates a complete PDF, and returns identical bytes for viewer and download',async()=>{
    const {provider,put}=local();
    const job=(await getReportJob('j'))!;
    await Promise.all([processReportJob(job),processReportJob(job)]);
    expect((await getReportJob('j'))?.status).toBe('ready');
    await processReportJob(job);
    expect(provider).toHaveBeenCalledTimes(1);
    const request=JSON.parse(provider.mock.calls[0][1].body as string);
    expect(request).toMatchObject({response_format:{type:'json_object'},max_tokens:6800,thinking:{type:'disabled'}});
    expect(put).toHaveBeenCalledTimes(1);
    const bytes=put.mock.calls[0][1];
    expect(new TextDecoder().decode(bytes.slice(0,5))).toBe('%PDF-');
    const doc=await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(25);
    expect(doc.getPage(0).node.Annots()?.size()).toBe(11);
    for(const mode of ['inline','attachment'] as const){
      const r=createReportDownloadResponse({body:bytes as Uint8Array<ArrayBuffer>},'report.pdf',mode);
      expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(bytes))).toBe(true);
    }
  });
  it('preserves an existing PDF and does not restart a ready report',async()=>{
    const {db,provider,put}=local();
    db.exec("UPDATE report_jobs SET status='ready',r2_key='reports/saved.pdf'");
    const ready=await processReportJob((await getReportJob('j'))!);
    expect(ready.r2Key).toBe('reports/saved.pdf');
    expect(provider).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });
  it('never stores truncated output or invalid JSON',async()=>{
    const {provider,put}=local();
    provider.mockResolvedValueOnce(response(undefined,'length')).mockResolvedValueOnce(response('{'));
    await expect(generateReportContent('a',sample)).rejects.toThrow('report_provider_incomplete');
    await expect(generateReportContent('a',sample)).rejects.toThrow('report_invalid_json');
    expect(put).not.toHaveBeenCalled();
  });
  it('keeps a valid retry attached to the purchased assessment',async()=>{
    const {db}=local();
    db.exec("UPDATE orders SET status='fulfilled',plan='resume'; UPDATE report_jobs SET status='retry_wait',attempt_count=1");
    const job=await retryReportJob('j');
    expect((await processReportJob(job!)).status).toBe('ready');
    expect(db.prepare('SELECT * FROM orders').get()).toMatchObject({id:'o',assessment_id:'a',status:'fulfilled',entitlement:'active'});
  });
  it.each(["entitlement='revoked'","status='refunded'","assessment_id='other'","plan='addon'"])('refuses a mismatched or revoked order %s',async condition=>{
    const {db,provider}=local();
    db.exec('UPDATE orders SET '+condition);
    await processReportJob((await getReportJob('j'))!);
    expect(provider).not.toHaveBeenCalled();
  });
  it('discards an in-flight file if the purchase was revoked',async()=>{
    const {db,provider,remove}=local();
    provider.mockImplementationOnce(async()=>{
      db.exec("UPDATE orders SET entitlement='revoked';UPDATE report_jobs SET status='failed',message='Access revoked'");
      return response();
    });
    const result=await processReportJob((await getReportJob('j'))!);
    expect(result.status).toBe('failed');
    expect(result.r2Key).toBeNull();
    expect(remove).toHaveBeenCalledOnce();
    expect((await retryReportJob('j'))?.status).toBe('failed');
  });
});

describe('verified checkout report dispatch',()=>{
  it('acknowledges payment without AI, then handles checkout return and timer concurrently just once',async()=>{
    const {db,provider,put}=local();
    db.exec('DELETE FROM report_jobs');
    await Promise.all([triggerFulfillment('o','cs'),triggerFulfillment('o','cs')]);
    expect(provider).not.toHaveBeenCalled();
    expect(db.prepare('SELECT status FROM orders').get()?.status).toBe('paid');
    expect(db.prepare('SELECT id FROM report_jobs').get()?.id).toMatch(/^job_r5_/);
    await Promise.all([drainPaidReports(),deliverPaidReport('o')]);
    await drainPaidReports();
    expect(db.prepare('SELECT status FROM orders').get()?.status).toBe('fulfilled');
    expect(provider).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledTimes(1);
  });
  it('never backfills historical purchases, voided orders or active generations',async()=>{
    const {db,provider}=local();
    await drainPaidReports();
    await deliverPaidReport('o');
    db.exec("UPDATE report_jobs SET id='job_r5_try'; UPDATE orders SET entitlement='revoked'");
    await drainPaidReports();
    db.exec("UPDATE orders SET entitlement='active'; UPDATE report_jobs SET status='generating',updated_at='2099-07-01T00:00:00.000Z'");
    await drainPaidReports();
    expect(provider).not.toHaveBeenCalled();
    expect(db.prepare('SELECT attempt_count FROM report_jobs').get()?.attempt_count).toBe(0);
  });
  it('recovers an interrupted generation and counts it against the existing attempt budget',async()=>{
    const {db,provider}=local();
    db.exec("UPDATE report_jobs SET id='job_r5_wait',status='generating',updated_at='2020-01-01T00:00:00.000Z'");
    await drainPaidReports();
    expect(provider).toHaveBeenCalledOnce();
    expect(db.prepare('SELECT * FROM report_jobs').get()).toMatchObject({status:'ready',attempt_count:1});
  });
  it('delays malformed-response retries and finalizes existing files without generation',async()=>{
    const {db,provider}=local();
    db.exec("UPDATE report_jobs SET id='job_r5_wait'");
    provider.mockResolvedValueOnce(response('{'));
    await drainPaidReports();
    expect(provider).toHaveBeenCalledOnce();
    expect(db.prepare('SELECT * FROM report_jobs').get()).toMatchObject({status:'retry_wait',attempt_count:1});
    await drainPaidReports();
    expect(provider).toHaveBeenCalledTimes(2);
    db.exec("UPDATE orders SET status='paid'");
    await drainPaidReports();
    expect(provider).toHaveBeenCalledTimes(2);
    expect(db.prepare('SELECT status FROM orders').get()?.status).toBe('fulfilled');
  });
});
