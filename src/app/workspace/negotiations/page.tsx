import type { Metadata } from 'next';
import { NegotiationList } from '@/components/journey/Batch6Workspace';
export const metadata: Metadata = { title: 'Private Negotiations | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() { return <NegotiationList />; }
