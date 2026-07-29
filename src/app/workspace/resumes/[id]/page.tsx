import type { Metadata } from 'next';
import { JourneyWorkspace } from '@/components/journey/JourneyWorkspace';
export const metadata: Metadata = { title: 'Resume Project | AI Career Test', robots: { index: false, follow: false } };
export default async function Page({params}:{params:Promise<{id:string}>}){ const {id}=await params; return <JourneyWorkspace module="resume" view="detail" resourceId={id} />; }
