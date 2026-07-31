import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NegotiationList } from '@/components/journey/Batch6Workspace';
import { publicJourneyEnabled } from '@/lib/server/journey';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Negotiations', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() {
  if (!publicJourneyEnabled('NEGOTIATION_PLANNER_ENABLED')) notFound();
  return <NegotiationList />;
}
