import type { Metadata } from 'next';
import { JobFeedClient } from '@/components/JobFeedClient';
export const metadata: Metadata={title:'Curated Job Feed',robots:{index:false,follow:false}};
export default async function JobFeedPage({searchParams}:{searchParams:Promise<{assessmentId?:string}>}){const{assessmentId}=await searchParams;return assessmentId?<JobFeedClient assessmentId={assessmentId}/>:<main id="main" className="section"><div className="shell prose panel"><h1>Job Feed</h1><p>Open Job Feed from an entitled assessment result or workspace link.</p></div></main>}
