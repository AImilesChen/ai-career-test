import type { Metadata } from 'next';
import { NewCoverLetterProject } from '@/components/journey/PrivateCoverLetterBuilder';
export const metadata: Metadata = { title: 'New Private Cover Letter | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() { return <NewCoverLetterProject />; }
