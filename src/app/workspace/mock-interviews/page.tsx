import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MockInterviewList } from '@/components/journey/Batch6Workspace';
import { publicJourneyEnabled } from '@/lib/server/journey';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Mock Interviews', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() {
  if (!publicJourneyEnabled('TEXT_MOCK_INTERVIEW_ENABLED')) notFound();
  return <MockInterviewList />;
}
