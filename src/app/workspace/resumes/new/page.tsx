import type { Metadata } from 'next';
import { JourneyWorkspace } from '@/components/journey/JourneyWorkspace';
export const metadata: Metadata = { title: 'Create Resume Project | AI Career Test', robots: { index: false, follow: false } };
export default function Page(){ return <JourneyWorkspace module="resume" view="new" />; }
