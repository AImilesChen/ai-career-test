import type { Metadata } from 'next';
import { NewPractice } from '@/components/journey/PrivatePractice';
export const metadata: Metadata = { title: 'New Private Interview Practice | AI Career Test', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ item?: string; version?: string }> }) { const query = await searchParams; return <NewPractice initialItem={query.item || ''} initialVersion={Math.max(1, Number(query.version) || 1)} />; }
