import type { Metadata } from 'next';
import { NewNegotiationCase } from '@/components/journey/Batch6Workspace';
export const metadata: Metadata = { title: 'New Negotiation Case', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() { return <NewNegotiationCase />; }
