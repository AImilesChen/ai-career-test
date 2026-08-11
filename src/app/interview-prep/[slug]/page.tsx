import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { PublicCatalogDetail } from '@/components/journey/PublicCatalog';
import { getPublicCatalogEntry } from '@/lib/server/journey-catalog';
import { JourneyError } from '@/lib/journey-contract';
import { publicCatalogTitle } from '@/lib/public-catalog-metadata';
import { publicPageMetadata } from '@/lib/seo-metadata';

export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const value = await getPublicCatalogEntry('interview', slug);
    if (value.availability.status !== 200) throw new Error('unavailable');
    const name = String(value.entry.title);
    return publicPageMetadata({ title: publicCatalogTitle(name, 'interview'), description: `Understand the intent, response structure, evidence prompts, pitfalls, and review information for ${name}.`, path: `/interview-prep/${slug}`, image: 'interview', type: 'article' });
  } catch { return { title: 'Unavailable', robots: { index: false, follow: false } }; }
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let value: Awaited<ReturnType<typeof getPublicCatalogEntry>>;
  try { value = await getPublicCatalogEntry('interview', slug); }
  catch (error) { if (error instanceof JourneyError && (error.status === 404 || error.status === 503)) notFound(); throw error; }
  if (value.availability.status === 301) permanentRedirect(`/interview-prep/${value.availability.location}`);
  if (value.availability.status !== 200) notFound();
  return <PublicCatalogDetail kind="interview" entry={value.entry} sources={value.sources} reviews={value.reviews} relations={value.relations} />;
}
