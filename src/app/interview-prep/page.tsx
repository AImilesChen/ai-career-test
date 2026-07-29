import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicCatalogPage } from '@/components/journey/PublicCatalog';
import { listPublicCatalog } from '@/lib/server/journey-catalog';
import { JourneyError } from '@/lib/journey-contract';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Interview Preparation Library | AI Career Test', description: 'Browse reviewed interview preparation guides and evidence prompts.', alternates: { canonical: '/interview-prep' } };
async function load(input: Record<string, string | undefined>) {
  try { return { state: 'ready' as const, data: await listPublicCatalog('interview', input) }; }
  catch (error) {
    if (error instanceof JourneyError && error.code === 'FEATURE_DISABLED') return { state: 'disabled' as const };
    if (error instanceof JourneyError && error.code === 'CONTENT_NOT_READY') return { state: 'not-ready' as const };
    throw error;
  }
}
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const value = await load(Object.fromEntries(Object.entries(raw).filter((item): item is [string, string] => typeof item[1] === 'string')));
  if (value.state === 'disabled') notFound();
  if (value.state === 'not-ready') return <main className="shell journey-state"><h1>This reviewed library is not ready yet</h1><p>We will publish it only after its minimum reviewed corpus is complete.</p></main>;
  return <PublicCatalogPage kind="interview" items={value.data.items} />;
}
