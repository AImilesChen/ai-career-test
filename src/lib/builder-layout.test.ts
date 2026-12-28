// @vitest-environment node
import { expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { applyEdits, noSignals, propose } from './builder-guide';
import { sampleText, sampleJob } from '@/components/builder/sample';
import { parseResume, readDraft, plain } from './builder-model';
import { renderResume } from './builder-pdf';
import { extractResumePdf } from './server/ats-document';
import { analyzeStructure } from './server/resume-quality';
import { matchJobEvidence } from './server/ats-evidence';
import {groupSkills,rewriteEvidence} from './builder-content';
const font = async (k:string) =>readFile('public/internal-fonts/cjk/'+k+'.ttf.gz');
const original=parseResume(sampleText);
const changes=propose(original,original,noSignals);
const draft=applyEdits(original,changes);

it('preserves old drafts and rejects an unknown layout',()=>{
 const legacy={...original,layout:undefined,theme:'tech'};
 expect(readDraft(legacy)).toEqual({...original,theme:'tech',layout:'standard'});
 expect(()=>readDraft({...draft,layout:'unknown'})).toThrow('layout');
 expect(readDraft({...draft,layout:'portfolio'}).layout).toEqual('portfolio');
});
it('groups only supplied skills and keeps protected wording, duplicate submissions and non-English text safe',()=>{
 expect(groupSkills('React, JavaScript, Figma, SQL, Azure, My tool',()=>0)).toContain('Design: Figma');
 expect(groupSkills('Excel (advanced), Power BI',()=>0)).toBe('Excel (advanced), Power BI');
 for(const l of ['Projected a 10% increase in sales.','I never built reports using Python.', 'Created Excel forecasts for up to 10 teams.', '在校期间学习统计。'])expect(rewriteEvidence(l)).toBe(l);
 expect(applyEdits(draft,propose(draft,draft,noSignals))).toEqual(draft);
});
it('adapts existing work to a new job without inventing requirements',()=>{
 const t=applyEdits(draft,propose(draft,draft,{...noSignals,priority:['Microsoft Excel','Tableau']}));
 expect(t.summary).toContain('Excel forecasts');
 expect(t.skills.startsWith('Spreadsheets: Excel')).toBe(true);
 expect(t.jobs[0].lines.split('\n')[0]).toContain('Excel');
 expect(plain(t)).not.toMatch(/Tableau/);
 expect(t.jobs[0].company).toEqual(draft.jobs[0].company);
});
it.each(['application','portfolio'] as const)('keeps text and drawing bounds in %s',async layout=>{
 const {pdf,pages}=await renderResume({...draft,layout},font);
 expect(pages.length).toBe(1);
 expect(pages[0].some(r=>r.serif&&r.text==='Maya Chen')).toBe(true);
 expect(pages[0].some(r=>r.path)).toBe(layout==='portfolio');
 const {text}=await extractResumePdf(pdf,24000,'builder');
 for(const v of ['Maya Chen','Alder Market','Summit College','25%','Power BI','Python','2023'])expect(text).toContain(v);
 if(layout==='application'){
 expect(analyzeStructure(text).score).toBeGreaterThanOrEqual(96);
 const {requirements,evidence}=matchJobEvidence(text,sampleJob);
 for (const label of ['SQL','Power BI','Excel']){
 const index=requirements.findIndex(r=>r.term.toLowerCase().includes(label.toLowerCase()));
 expect(evidence[index]?.state).toBe('supported');
 }
 }
 const long={...draft,layout,name:'梁梅 '+('Taylor '.repeat(11)),contact:'long.address.'+'a'.repeat(95)+'@example.com',jobs:Array.from({length:14},(_,i)=>({...draft.jobs[0],title:'Senior analyst at a long division name '+i,company:'Company '+i}))};
 const output=await renderResume(long,font);
 expect(output.pages.length).toBeGreaterThan(1);
 for(const page of output.pages){
 const rows=page.filter(r=>r.text);
 expect(rows.length).toBeGreaterThan(0);
 for(const r of rows){
  expect(r.y).toBeGreaterThanOrEqual(40);
  expect(r.x+(r.length||0)).toBeLessThanOrEqual(596.01);
  if(layout==='portfolio'&&r.x<428)expect(r.x+(r.length||0)).toBeLessThanOrEqual(406.01);
 }
 }
 const all=output.pages.flat().map(r=>r.text).join(' ');
 expect(all).toContain('Company 13');
},30000)


it('respects existing category labels, including em dashes and uncommon terms',()=>{
 const raw='Data engineering — SQL, dbt, BigQuery\nExperimentation — A/B testing, power analysis';
 expect(groupSkills(raw,()=>0)).toBe('Data engineering: SQL, dbt, BigQuery\nExperimentation: A/B testing, power analysis');
});
