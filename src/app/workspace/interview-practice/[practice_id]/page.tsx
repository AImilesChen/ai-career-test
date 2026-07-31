import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PracticeEditor } from '@/components/journey/PrivatePractice';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Interview Practice', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ practice_id: string }> }) {
  if (!publicJourneyEnabled('PRIVATE_INTERVIEW_PRACTICE_ENABLED')) notFound();
  const { practice_id } = await params;
  return <PracticeEditor practiceId={practice_id} />;
}
