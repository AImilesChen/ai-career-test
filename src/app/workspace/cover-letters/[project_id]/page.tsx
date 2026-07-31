import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CoverLetterEditor } from '@/components/journey/PrivateCoverLetterBuilder';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Cover Letter', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ project_id: string }> }) {
  if (!publicJourneyEnabled('COVER_LETTER_BUILDER_ENABLED')) notFound();
  const { project_id } = await params;
  return <CoverLetterEditor projectId={project_id} />;
}
