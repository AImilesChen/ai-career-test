import { PDFDocument, PDFName, StandardFonts, rgb, type PDFImage, type PDFFont, type PDFPage } from 'pdf-lib';
import occupations from '../occupation-index.json';
import { relatedWork, type ReportContext, type ReportText } from './career-report';

const paper = rgb(.998,.986,.952), ink = rgb(.036,.207,.19), green = rgb(0,.41,.30);
const mint = rgb(.91,.95,.90), muted = rgb(.25,.36,.34), line = rgb(.79,.85,.79);
const orange = rgb(.91,.34,.08), peach = rgb(.995,.928,.82);
const labels: Record<string,string> = {
  realistic:'Hands-on work', investigative:'Investigation', artistic:'Creative work', social:'Helping others',
  enterprising:'Influence', conventional:'Organizing information', openness:'Imagination',
  conscientiousness:'Attention to detail', extraversion:'Starting conversations', agreeableness:'Empathy',
  emotionalStability:'Feeling relaxed', stability:'Predictable hours', autonomy:'Independence', impact:'Community benefit',
  compensation:'Earning potential', growth:'Learning', creativity:'Original work', communication:'Explaining ideas',
  analysis:'Evaluating evidence', digitalFluency:'Simple scripting', planning:'Planning', adaptability:'Adapting methods',
  matchScore:'Overall fit', interestFit:'Interest fit', personalityFit:'Work style fit', skillsFit:'Skill fit',
  valuesFit:'Values fit', aiLeverageScore:'AI leverage', interests:'Interests', personality:'Work style', values:'Values', skills:'Skills',
};
const illustrated = new Set(['19-3022.00','15-2031.00','15-2051.01','19-3011.00','33-3021.06']);
type Assets = { fetch(request: Request): Promise<Response> };
const pageWidth = 595, pageHeight = 842, margin = 44, width = pageWidth - 2*margin;
const number = (n:number) => String(n).padStart(2,'0');
const printable = (s:string) => s.replace(/[‐‑‒–—―]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"')
  .replace(/…/g,'...').replace(/→/g,'to').replace(/\s+/g,' ').trim();

function wrap(text:string,font:PDFFont,size:number,w:number) {
  const result: string[] = [];
  let buffer = '';
  for (const word of printable(text).split(' ')) {
    const next = buffer ? buffer+' '+word : word;
    if (font.widthOfTextAtSize(next,size) <= w) { buffer = next; continue; }
    if (buffer) result.push(buffer);
    buffer = '';
    for (const c of word) {
      if (font.widthOfTextAtSize(buffer+c,size)>w) { result.push(buffer); buffer=''; }
      buffer+=c;
    }
  }
  if (buffer) result.push(buffer);
  return result;
}

export async function createReportPdf(context:ReportContext, text:ReportText, assets?:Assets) {
  const doc = await PDFDocument.create();
  doc.setTitle('Your career direction | AI Career Test');
  doc.setAuthor('AI Career Test');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const art = new Map<string,PDFImage>();
  const codes = context.roles.flatMap(r => r.code && illustrated.has(r.code) ? [r.code] : []);
  if (assets) await Promise.all(['cover', ...codes].map(async key => {
    try {
      const r = await assets.fetch(new Request('https://assets.internal/report-art/'+key+'.jpg'));
      if (r.ok) art.set(key,await doc.embedJpg(await r.arrayBuffer()));
    } catch { /* A missing illustration must not interrupt delivery. */ }
  }));
  let page:PDFPage, y=0, current='', chapter='';
  const toc: [string,number][] = [];
  const { roles, profile, limited, modern, sparse } = context;
  const profileLabels = modern ? labels : { ...labels, openness:'Openness', conscientiousness:'Conscientiousness', extraversion:'Extraversion', agreeableness:'Agreeableness', emotionalStability:'Emotional stability', stability:'Stability', autonomy:'Autonomy', impact:'Impact', compensation:'Compensation', growth:'Growth', creativity:'Creativity', communication:'Communication', analysis:'Analysis', digitalFluency:'Digital fluency', planning:'Planning', adaptability:'Adaptability' };
  const p = text.profile;
  const label = limited ? 'Exploration' : 'Career direction';
  function draw(s:string,x:number,top:number,size=13,font=normal,color=ink) {
    page.drawText(printable(s), { x,y:pageHeight-top-size,size,font,color });
  }
  function box(x:number,top:number,w:number,h:number,color=mint) {
    page.drawRectangle({x,y:pageHeight-top-h,width:w,height:h,color});
  }
  function base() {
    page=doc.addPage([pageWidth,pageHeight]);
    box(0,0,pageWidth,pageHeight,paper);
    page.drawCircle({x:55,y:pageHeight-33,size:5,color:orange});
    page.drawEllipse({x:50,y:pageHeight-42,xScale:6,yScale:3,color:green});
    page.drawEllipse({x:61,y:pageHeight-42,xScale:5,yScale:3,color:rgb(.39,.60,.12)});
    draw('AI Career Test',74,28,14,bold);
    draw('PERSONAL CAREER REPORT',404,32,10,bold,muted);
    box(margin,60,width,.8,line);
    y=83;
  }
  function start(section:string,title:string,index?:string,continued=false) {
    base();
    current=title; chapter=section;
    if(index) toc.push([index,doc.getPageCount()]);
    box(margin,y+3,13,8,orange);
    draw(section.toUpperCase()+(continued?'   /   CONTINUED':''),margin+22,y,10,bold,green);
    y+=22;
    const size = title.length>56 ? 24 : 30;
    for (const row of wrap(title,bold,size,width)) {
      draw(row,margin,y,size,bold); y+=size+5;
    }
    y+=16;
  }
  function ensure(space:number) {
    if(y+space>767) start(chapter,current,undefined,true);
  }
  function paragraph(heading:string,body:string,shade?:ReturnType<typeof rgb>) {
    const pad=shade?16:0;
    const lines=wrap(body,normal,13.5,width-pad*2);
    const headings=wrap(heading,bold,17,width-pad*2);
    const height=pad*2+headings.length*21+7+lines.length*19;
    ensure(height);
    if (shade) box(margin,y,width,height,shade);
    y+=pad;
    for(const row of headings) {draw(row,margin+pad,y,17,bold);y+=21;}
    y+=7;
    for(const row of lines){ draw(row,margin+pad,y,13.5);y+=19; }
    y+=pad+21;
  }
  function graph(values:Record<string,number>,caption:string,image?:PDFImage) {
    const rows=Object.entries(values).filter(([k])=>labels[k]);
    if(!rows.length) return;
    const h=Math.max(rows.length*23+58,image?154:0);
    ensure(h);
    box(margin,y,width,h);
    const offset=image?196:0;
    if(image) {
      const dim=image.scaleToFit(offset, h);
      page.drawImage(image,{x:margin,y:pageHeight-y-h+(h-dim.height)/2,...dim});
    }
    const left=margin+offset+15, startX=left+(image?97:170);
    const barWidth=pageWidth-margin-49-startX;
    draw(caption,left,y+12,11,bold,green);
    rows.forEach(([key,score],i)=>{
      const row=y+36+23*i;
      draw(profileLabels[key],left,row,11,bold);
      box(startX,row+5,barWidth,6,line);
      box(startX,row+5,barWidth*score/100,6,green);
      draw(String(score),pageWidth-margin-36,row,11,bold);
    });
    y+=h+22;
  }
  function listRows(withScores:boolean) {
    roles.forEach(r=>{
      const rows=wrap(r.title,bold,13,width-96);
      ensure(rows.length*17+15);
      box(margin,y,width,.6,line);
      if (withScores && r.scores.matchScore!==undefined) draw(r.scores.matchScore+' / 100',478,y+8,12,bold,green);
      y+=8;
      for(const row of rows){draw(row,margin,y,13,bold); y+=17;}
      y+=7;
    });
    y+=18;
  }
  base();
  const cover=page!;
  start('Your overview',limited?'Different ways to work':'Where to look first','Your direction');
  paragraph(limited?'Why these examples are unranked':'The central decision', limited?
    'Your interest answers do not separate the options clearly enough to rank them. The occupations below illustrate different types of work. Compare the tasks before narrowing the list.':p.decision,mint);
  listRows(!limited);
  if(limited) paragraph('What to notice',p.decision);
  paragraph('What could change your mind',p.tie,peach);
  if(sparse) paragraph('About this earlier result','Only part of your original assessment is available. These observations use the saved directions and available scores. Missing preferences have been left open.');
  start('Your profile','What holds your attention','Interests');
  graph(sparse?profile.totals:profile.riasec,sparse?'Saved summary   /   100':'Interest themes   /   100');
  paragraph('The pattern in your answers',p.pattern);
  paragraph('A distinction worth making',p.tension,peach);
  start('Your profile','How you like to work','Working conditions');
  graph(profile.bigFive,modern?'Work style self-ratings   /   100':'Saved work style   /   100');
  paragraph('Conditions to look for',p.environment);
  paragraph('What a job title can hide',p.boundaries,mint);
  start('Your profile','What makes a role worth taking','Work values');
  graph(profile.workValues,'Work values   /   100');
  paragraph('A trade-off you may face',p.values);
  paragraph('How to compare two offers',p.priorities,peach);
  start('Your profile','Strengths to build on','Skills');
  graph(profile.skills,'Self-rated skills   /   100');
  paragraph('Where these skills work together',p.strengths);
  paragraph('A capability to develop',p.development,mint);
  roles.forEach((r,i)=>{
    const detail=text.roles[r.id];
    const heading=limited?'Occupational example':('Career profile   /   '+number(i+1));
    start(heading,r.title,i===0?(limited?'Occupational examples':'Career profiles'):undefined);
    graph(r.scores,'Saved fit   /   100',art.get(r.code||''));
    paragraph('The work and its outcome',detail.work);
    paragraph(limited?'A preference to explore':'Where your answers connect',detail.evidence);
    paragraph('What may be less appealing',detail.friction,peach);
    start('Evaluating the work',r.title);
    paragraph('Reading between the lines of a vacancy',detail.filter,mint);
    paragraph('What readiness looks like',detail.readiness);
    paragraph('Two ways the work could develop',detail.trajectory);
    if(r.themes.length) paragraph('Common interests in this occupation',r.themes.join('   /   ')+'. These describe the work in general. The balance can vary by employer.',peach);
  });
  let firstRelated = true;
  relatedWork(context).forEach((neighbors,i)=>{
    if(!neighbors.length) return;
    start('Related work   /   Unranked',roles[i].title,firstRelated?'Related occupations':undefined);
    firstRelated=false;
    paragraph('If this type of work appeals to you','Compare what each role produces and who uses it. These two occupations are included for context and have no personal fit score.');
    neighbors.forEach(({title,summary,shift},j)=>{
      const note=shift.delta ? ' This profile puts '+(shift.delta>0?'more':'less')+' emphasis on '+shift.name.toLowerCase()+' than the occupation in the heading.' : '';
      paragraph(title,summary+note,j===0?mint:peach);
    });
  });
  start('Your decision','Choosing between directions','Comparing options');
  listRows(false);
  paragraph('Which problem would you rather solve?',p.choice);
  paragraph('When a different path makes sense',p.alternative,mint);
  start('Your development','What to learn first','Development priorities');
  paragraph('Where to invest your effort',p.learning,mint);
  paragraph('Where human judgment matters',p.ai);
  paragraph('Resume and interview evidence',p.resume);
  start('Optional planning guide','The next three months','30 / 60 / 90 days');
  paragraph('30 days   /   Narrow the options',p.near,mint);
  paragraph('60 days   /   Check the requirements',p.middle);
  paragraph('90 days   /   Decide what to pursue',p.later,peach);
  start('Looking ahead','Your next decision','Longer-term direction');
  paragraph('How the direction could evolve',p.future);
  paragraph('One decision to make now',p.next,mint);
  paragraph('How to read these results',(modern?
    (limited?'The examples are unranked.':'Fit combines interests (65%), work style (20%) and self-rated skills (15%). Values and AI preferences do not change the order.') :
    'This report uses your saved assessment. It preserves the original career directions without applying a new scoring method.')+
    ' Self-ratings describe your responses, not proof of skills, qualifications or hiring odds. Verify local entry requirements before committing to training.');
  if(roles.some(r=>r.code)) {
    const credit='Adapted from the O*NET® 31.1 Database, USDOL/ETA, under CC BY 4.0. AI Career Test selected and rescaled data and developed its own matching method. USDOL/ETA has not approved, endorsed or tested these changes. O*NET® is a trademark of USDOL/ETA. Attribution and license details at aicareertest.work/methodology#data-sources';
    const lines=wrap(credit,normal,10,width);
    ensure(lines.length*14);
    for(const row of lines){draw(row,margin,y,10,normal,muted);y+=14;}
  }
  page=cover;
  function center(s:string,top:number,size:number,font=bold,color=ink) {
    draw(s,(pageWidth-font.widthOfTextAtSize(s,size))/2,top,size,font,color);
  }
  center('Your career direction',93,38);
  center('Your preferences, career options and next steps',150,15,normal,muted);
  const picture=art.get('cover');
  if(picture) page.drawImage(picture,{x:margin,y:pageHeight-453,width,height:266});
  else {
    box(margin,194,width,242);
    y=210;
    const rows=wrap(p.decision,bold,16,width-52);
    if (rows.length<=9) for(const row of rows){draw(row,margin+26,y,16,bold);y+=22;}
    else center('A personal guide to comparing your options',296,18);
  }
  box(margin,468,width,49,ink);
  center((modern?'40 questions       /       '+occupations.length+' occupations':'Original assessment')+'       /       '+roles.length+(limited?' examples':' directions'),483,14,bold,paper);
  const pages=doc.getPages();
  const links=doc.context.obj([]);
  toc.forEach(([title,num],i)=>{
    const x=margin+(i%2)*261, top=541+Math.floor(i/2)*32;
    box(x,top,246,.7,line);
    draw(number(num),x,top+8,12,bold,green);
    draw(title,x+32,top+8,12,bold);
    const link = doc.context.obj({
      Type:'Annot', Subtype:'Link', Border:[0,0,0],
      Rect:[x,pageHeight-top-29,x+246,pageHeight-top],
      Dest:[pages[num-1].ref,PDFName.of('Fit')],
    });
    links.push(doc.context.register(link));
  });
  center('For personal exploration. Based on your saved assessment.',748,11,normal,muted);
  cover.node.set(PDFName.of('Annots'),links);
  pages.forEach((sheet,i)=>{
    page=sheet;
    box(margin,787,width,.8,line);
    draw(label+'   /   AI Career Test',margin,799,10,bold,muted);
    draw(number(i+1)+'   /   '+number(pages.length),495,799,11,bold,green);
  });
  return doc.save();
}
