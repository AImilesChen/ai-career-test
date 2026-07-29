import type { Metadata } from 'next';
import { JourneyWritingWorkspace } from '@/components/journey/JourneyWritingWorkspace';
export const metadata: Metadata = { title: 'New Mock Interview | AI Career Test', robots: { index: false, follow: false } };
export default function Page(){ return <JourneyWritingWorkspace module="mock" view="new" />; }
