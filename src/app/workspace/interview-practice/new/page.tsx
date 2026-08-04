import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NewPractice } from '@/components/journey/PrivatePractice';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'New Private Interview Practice', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ item?: string; version?: string; target?: string }> }) {
  if (!publicJourneyEnabled('PRIVATE_INTERVIEW_PRACTICE_ENABLED')) notFound();
  const query = await searchParams;
  return <NewPractice initialItem={query.item || ''} initialVersion={Math.max(1, Number(query.version) || 1)} initialTarget={query.target || ''} />;
}
