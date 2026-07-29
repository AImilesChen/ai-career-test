import type { Metadata } from 'next';
import { JourneyWorkspace } from '@/components/journey/JourneyWorkspace';
export const metadata: Metadata = { title: 'Private Interview Practice | AI Career Test', robots: { index: false, follow: false } };
export default function Page(){ return <JourneyWorkspace module="practice" view="list" />; }
