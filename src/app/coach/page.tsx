import type { Metadata } from 'next';
import { CoachClient } from '@/components/CoachClient';
export const metadata: Metadata={title:'Career Coach',robots:{index:false,follow:false}};
export default async function CoachPage({searchParams}:{searchParams:Promise<{assessmentId?:string}>}){const{assessmentId}=await searchParams;return assessmentId?<CoachClient assessmentId={assessmentId}/>:<main id="main" className="section"><div className="shell prose panel"><h1>Career Coach</h1><p>Open Coach from an entitled assessment result or workspace link.</p></div></main>}
