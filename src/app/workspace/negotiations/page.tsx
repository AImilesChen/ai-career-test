import type { Metadata } from 'next';
import { JourneyNegotiationWorkspace } from '@/components/journey/JourneyNegotiationWorkspace';
export const metadata: Metadata = { title: 'Negotiation Planner | AI Career Test', robots: { index: false, follow: false } };
export default function Page(){ return <JourneyNegotiationWorkspace view="list" />; }
