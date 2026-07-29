import type { Metadata } from 'next';
import { JourneyWritingWorkspace } from '@/components/journey/JourneyWritingWorkspace';
export const metadata: Metadata = { title: 'Mock Interview | AI Career Test', robots: { index: false, follow: false } };
export default async function Page({params}:{params:Promise<{id:string}>}){ const {id}=await params; return <JourneyWritingWorkspace module="mock" view="detail" resourceId={id} />; }
