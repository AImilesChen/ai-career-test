import type { Metadata } from 'next';
import { MockInterviewSession } from '@/components/journey/Batch6Workspace';
export const metadata: Metadata = { title: 'Private Mock Interview | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ session_id: string }> }) { const { session_id } = await params; return <MockInterviewSession sessionId={session_id} />; }
