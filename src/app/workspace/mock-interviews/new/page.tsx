import type { Metadata } from 'next';
import { NewMockInterview } from '@/components/journey/Batch6Workspace';
export const metadata: Metadata = { title: 'New Mock Interview | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() { return <NewMockInterview />; }
