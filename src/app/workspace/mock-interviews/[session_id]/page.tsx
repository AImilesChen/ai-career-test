import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MockInterviewSession } from '@/components/journey/Batch6Workspace';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Mock Interview', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ session_id: string }> }) {
  if (!publicJourneyEnabled('TEXT_MOCK_INTERVIEW_ENABLED')) notFound();
  const { session_id } = await params;
  return <MockInterviewSession sessionId={session_id} />;
}
