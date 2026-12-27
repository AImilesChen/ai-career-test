import type { Metadata } from 'next';
import { Editor } from '@/components/builder/Editor';
import { isResumeTemplate } from '@/lib/resume-templates';
import { notFound } from 'next/navigation';
import { NewResumeProject } from '@/components/journey/PrivateResumeBuilder';
import { publicJourneyEnabled } from '@/lib/server/journey';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'New Private Resume',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!publicJourneyEnabled('RESUME_BUILDER_V2_ENABLED')) notFound();
  const q = await searchParams;
  // Previous project, job and cover letter workflows need their original evidence IDs.
  if (q.legacy === '1' || q.returnTo || q.target || q.targetId || q.targetJobId || q.targetCareerId || q.jobId)
    return <NewResumeProject />;
  return (
    <Editor
      theme={isResumeTemplate(q.template) ? q.template : 'classic'}
      start={typeof q.start === 'string' ? q.start : ''}
      role={typeof q.role === 'string' ? q.role.slice(0, 100) : ''}
    />
  );
}
