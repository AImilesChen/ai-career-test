import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NewCoverLetterProject } from '@/components/journey/PrivateCoverLetterBuilder';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'New Private Cover Letter', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() {
  if (!publicJourneyEnabled('COVER_LETTER_BUILDER_ENABLED')) notFound();
  return <NewCoverLetterProject />;
}
