import type { Metadata } from 'next';
import { redirect, notFound } from 'next/navigation';
import { ResumeProjectList } from '@/components/journey/PrivateResumeBuilder';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Private Resume Builder',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')) notFound();
  const query = await searchParams;
  if (!Object.keys(query).length) redirect('/workspace/resumes/new?start=drafts');
  return <ResumeProjectList />;
}
