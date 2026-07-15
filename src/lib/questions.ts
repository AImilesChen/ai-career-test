export type Dimension='interests'|'personality'|'values'|'skills';
const stems=[
'I enjoy building or repairing tangible things.','I like investigating why systems behave as they do.','I feel energized by creative, open-ended work.','I enjoy helping people learn or grow.','I am comfortable persuading others around an idea.','I prefer organizing details into a dependable process.','I stay calm when priorities change.','I gain energy from frequent collaboration.','I usually finish tasks well before a deadline.','I look for new approaches rather than familiar ones.',
'I value stable expectations in my work.','I want room to decide how I reach an outcome.','Meaningful social impact matters in my career.','Strong earning potential matters to me.','I want regular opportunities to learn.','Creative expression matters in my work.','I can explain complex ideas in simple language.','I am confident analyzing information and patterns.','I learn new digital tools quickly.','I can plan work across several milestones.',
'I would enjoy testing ideas through experiments.','I would enjoy designing a visual or written concept.','I would enjoy coaching someone through a challenge.','I would enjoy leading a project toward a goal.','I would enjoy maintaining accurate records.','I would enjoy working outdoors or with equipment.','I prefer reflection before group discussion.','I adapt my communication to different people.','I notice details others may miss.','I am curious about unfamiliar fields.',
'I would trade some income for more autonomy.','I prefer visible progress over abstract recognition.','I want my work to benefit a community.','I value a clear path for professional growth.','I enjoy learning alongside changing technology.','I can identify which tasks technology may support.','I can judge whether an automated output makes sense.','I know how to protect sensitive information at work.','I can turn a broad goal into practical next steps.','I am ready to test a new career direction in a small way.'
];
export const questions=stems.map((text,i)=>({id:i+1,text,dimension:(['interests','personality','values','skills'] as Dimension[])[Math.floor(i/10)]}));
export const choices=[{label:'Not like me',value:1},{label:'A little like me',value:2},{label:'Somewhat like me',value:3},{label:'Mostly like me',value:4},{label:'Very much like me',value:5}];
export function score(answers:Record<number,number>){
 const totals:Record<Dimension,number>={interests:0,personality:0,values:0,skills:0};
 questions.forEach(q=>totals[q.dimension]+=answers[q.id]??0);
 const strongest=(Object.entries(totals) as [Dimension,number][]).sort((a,b)=>b[1]-a[1])[0][0];
 const matches:Record<Dimension,string[]>={interests:['Product Designer','Research Analyst','Environmental Planner'],personality:['Project Manager','People Operations Specialist','Customer Insights Lead'],values:['Community Program Manager','Learning & Development Specialist','Sustainability Coordinator'],skills:['Data Analyst','Digital Operations Specialist','AI Enablement Coordinator']};
 return {totals,strongest,matches:matches[strongest]};
}
