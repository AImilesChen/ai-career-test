import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NegotiationCaseEditor } from '@/components/journey/Batch6Workspace';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Negotiation Case', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ case_id: string }> }) {
  if (!publicJourneyEnabled('NEGOTIATION_PLANNER_ENABLED')) notFound();
  const { case_id } = await params;
  return <NegotiationCaseEditor caseId={case_id} />;
}
