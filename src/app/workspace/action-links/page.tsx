import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ActionLinks } from '@/components/journey/PrivatePractice';
import { publicJourneyEnabled } from '@/lib/server/journey';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Action Links', robots: { index: false, follow: false } };
export default function Page() {
  if (!publicJourneyEnabled('PRIVATE_INTERVIEW_PRACTICE_ENABLED') || !publicJourneyEnabled('JOURNEY_TASK_LINKS_ENABLED')) notFound();
  return <ActionLinks />;
}
