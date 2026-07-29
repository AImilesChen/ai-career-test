import type { Metadata } from 'next';
import { JourneyWorkspace } from '@/components/journey/JourneyWorkspace';
export const metadata: Metadata = { title: 'Private Interview Practice | AI Career Test', robots: { index: false, follow: false } };
export default async function Page({params}:{params:Promise<{id:string}>}){ const {id}=await params; return <JourneyWorkspace module="practice" view="detail" resourceId={id} />; }
