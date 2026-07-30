import type { Metadata } from 'next';
import { NewResumeProject } from '@/components/journey/PrivateResumeBuilder';

export const metadata: Metadata = { title: 'New Private Resume | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() { return <NewResumeProject />; }
