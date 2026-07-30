import type { Metadata } from 'next';
import { ResumeProjectList } from '@/components/journey/PrivateResumeBuilder';

export const metadata: Metadata = { title: 'Private Resume Builder | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() { return <ResumeProjectList />; }
