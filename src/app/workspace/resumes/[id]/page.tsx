import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ResumeEditor } from '@/components/journey/PrivateResumeBuilder';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Edit Private Resume', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')) notFound();
  const { id } = await params;
  return <ResumeEditor projectId={id} />;
}
