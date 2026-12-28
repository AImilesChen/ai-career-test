// @vitest-environment node
import { expect, it } from 'vitest';
import { empty, readDraft, position } from './builder-model';
import { newSchool, schoolText } from './builder-education';
import { detailPrompt, relatedAnswers } from './builder-versions';
import { renderResume } from './builder-pdf';
import { extractResumePdf } from './server/ats-document';
import { buildBuilderDocx } from './resume-docx';
import { extractDocxText } from './server/resume-pipeline';
import { plausibleClaim } from './server/builder-claims';
import { cleanInput } from './builder-generation';
import { generateSections, readWritingResult, type WritingAttempt } from './server/builder-generation';

it('preserves legacy lines, two independent degrees and dates through storage, PDF and Word', async () => {
  const legacy = 'Old training\nCertificate';
  const entries = [
    {...newSchool('a'), school:'West College', degree:'Bachelor of Arts', field:'History', year:'2019'},
    {...newSchool('b'), school:'East College', degree:'MBA', studying:true, year:'2028'},
  ];
  const d = readDraft(JSON.parse(JSON.stringify({...empty(), name:'Alex', educationLegacy:legacy, educationEntries:entries, education:schoolText(entries, legacy)})));
  expect(d.educationEntries).toEqual(entries);
  expect(readDraft({...d, education:legacy}).educationEntries).toBeUndefined();
  expect(readDraft({...empty(),education:legacy}).education).toBe(legacy);
  expect(()=>readDraft({...d, educationEntries:[entries[0],entries[0]]})).toThrow();
  const pdf = await renderResume(d, async () => { throw Error('unexpected font'); });
  for(const document of [(await extractResumePdf(pdf.pdf, 30000)).text, extractDocxText(buildBuilderDocx(d))]) {
    expect(document.replace(/\s+/g,' ')).toMatch(/Old training.*Certificate.*Bachelor of Arts in History.*West College, 2019.*MBA.*East College, Expected 2028/);
    expect(document.match(/MBA/g)).toHaveLength(1);
  }
});

it('does not attribute a sales data outcome to an inventory check', () => {
  const d = {...empty(),role:'Operations Manager',jobs:[{...position(),lines:'Checked inventory records.\nCleaned customer and sales records using Excel.'}]};
  const answers = [['job0:0','job0:1']];
  expect(relatedAnswers(d,answers)).toEqual([]);
  expect(plausibleClaim('Checked inventory records. Improved sales data accuracy from 85% to 98%.',
    'Improved inventory accuracy from 85% to 98%.')).toBe(false);
  expect(detailPrompt(d,'',answers)?.question).toContain('inventory');
  expect(detailPrompt(d,'',answers,'job0:1')?.line).toContain('customer');
});

const input=cleanInput({whole:true,mode:'Advanced',focus:[],target:'Operations Manager',blocks:[{id:'job0',lines:['Checked inventory records.', 'Reconciled vendor invoices in Excel.']}]});
it('keeps a valid edit when a different bullet invented a metric and the profile was invalid', () => {
  const sections = [{id:'job0',reason:'clarity',lines:[
    {text:'Checked inventory records and raised accuracy by 55%.',refs:['job0:0']},
    {text:'Used Excel to reconcile invoices from vendors.',refs:['job0:1']},
  ]},{id:'summary',reason:'profile',lines:[{text:'Managed 70 people.',refs:['job0:0']}]}];
  const result=readWritingResult(input,JSON.stringify({sections}),{});
  expect(result).toHaveLength(1);
  expect(result[0].lines).toEqual(['Used Excel to reconcile invoices from vendors.', 'Checked inventory records.']);
  expect(readWritingResult(input,JSON.stringify({sections:[sections[0],sections[0]]}),{})).toEqual([]);
});

it('does not treat a missing role as a complete rewrite, and isolates summary-only retries',()=>{
  const extra = {...input, blocks:[...input.blocks,{id:'job1', lines:['Prepared weekly stock reports.']}]};
  const attempt: WritingAttempt={};
  const sections=[{id:'job0',reason:'clarity',lines:[
    {text:'Checked inventory records.',refs:['job0:0']},
    {text:'Used Excel to reconcile invoices from vendors.',refs:['job0:1']},
  ]}];
  const edits=readWritingResult(extra, JSON.stringify({sections}),attempt);
  expect(edits).toHaveLength(1);
  expect(attempt.incomplete).toBe(true);
  expect(readWritingResult(extra, JSON.stringify({sections}),{profileOnly:true})).toEqual([]);
});

it('distinguishes unavailable service from an unhelpful draft without a network call', async()=>{
  const attempt: WritingAttempt = {};
  expect(await generateSections(input,{DEEPSEEK_API_KEY:'offline'}, async()=>new Response(null,{status:503}),attempt)).toEqual([]);
  expect(attempt.unavailable).toBe(true);
});
