import type { Metadata } from 'next';
import { MockInterviewList } from '@/components/journey/Batch6Workspace';
export const metadata: Metadata = { title: 'Private Mock Interviews | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() { return <MockInterviewList />; }
