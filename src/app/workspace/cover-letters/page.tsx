import type { Metadata } from 'next';
import { JourneyWritingWorkspace } from '@/components/journey/JourneyWritingWorkspace';
export const metadata: Metadata = { title: 'Cover Letters | AI Career Test', robots: { index: false, follow: false } };
export default function Page(){ return <JourneyWritingWorkspace module="cover" view="list" />; }
