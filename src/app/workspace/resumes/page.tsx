import type { Metadata } from 'next';
import { JourneyWorkspace } from '@/components/journey/JourneyWorkspace';
export const metadata: Metadata = { title: 'Resume Builder | AI Career Test', robots: { index: false, follow: false } };
export default function Page(){ return <JourneyWorkspace module="resume" view="list" />; }
