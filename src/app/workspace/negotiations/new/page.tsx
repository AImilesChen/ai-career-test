import type { Metadata } from 'next';
import { JourneyNegotiationWorkspace } from '@/components/journey/JourneyNegotiationWorkspace';
export const metadata: Metadata = { title: 'New Negotiation Plan | AI Career Test', robots: { index: false, follow: false } };
export default function Page(){ return <JourneyNegotiationWorkspace view="new" />; }
