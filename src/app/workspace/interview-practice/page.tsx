import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PracticeList } from '@/components/journey/PrivatePractice';
import { publicJourneyEnabled } from '@/lib/server/journey';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Interview Practice', robots: { index: false, follow: false } };
export default function Page() {
  if (!publicJourneyEnabled('PRIVATE_INTERVIEW_PRACTICE_ENABLED')) notFound();
  return <PracticeList />;
}
