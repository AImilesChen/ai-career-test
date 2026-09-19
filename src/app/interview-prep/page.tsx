import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicCatalogPage } from '@/components/journey/PublicCatalog';
import { listPublicCatalog } from '@/lib/server/journey-catalog';
import { JourneyError } from '@/lib/journey-contract';
import { publicCatalogMetadata } from '@/lib/seo-metadata';

export const dynamic = 'force-dynamic';
const title = 'Interview Preparation — Questions, Intent & Evidence';
const description = 'Browse reviewed interview-preparation topics by role, competency, question type, and evidence prompts.';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  return publicCatalogMetadata({ title, description, path: '/interview-prep', image: 'interview', searchParams: await searchParams });
}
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
  const input = Object.fromEntries(Object.entries(raw).filter((item): item is [string, string] => typeof item[1] === 'string'));
  const value = await load(input);
  if (value.state !== 'ready') notFound();
  const hasActiveFilter = Object.entries(value.data.filters).some(([key, filterValue]) => key !== 'page' && String(filterValue || '').trim().length > 0);
  if (value.data.page > 1 && !hasActiveFilter && value.data.items.length === 0) notFound();
  return <PublicCatalogPage kind="interview" items={value.data.items} filters={value.data.filters} page={value.data.page} hasNext={value.data.hasNext} />;
}
