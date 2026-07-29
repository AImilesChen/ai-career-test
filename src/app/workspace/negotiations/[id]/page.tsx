import type { Metadata } from 'next';
import { JourneyNegotiationWorkspace } from '@/components/journey/JourneyNegotiationWorkspace';
export const metadata: Metadata = { title: 'Negotiation Plan | AI Career Test', robots: { index: false, follow: false } };
export default async function Page({params}:{params:Promise<{id:string}>}){ const {id}=await params; return <JourneyNegotiationWorkspace view="detail" resourceId={id} />; }
