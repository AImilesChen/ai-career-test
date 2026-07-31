import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ResumeProjectList } from '@/components/journey/PrivateResumeBuilder';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Private Resume Builder', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() {
  if (!publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')) notFound();
  return <ResumeProjectList />;
}
