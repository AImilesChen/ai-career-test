import type { Metadata } from 'next';
import { NegotiationCaseEditor } from '@/components/journey/Batch6Workspace';
export const metadata: Metadata = { title: 'Private Negotiation Case | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ case_id: string }> }) { const { case_id } = await params; return <NegotiationCaseEditor caseId={case_id} />; }
