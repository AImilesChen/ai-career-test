import type { Metadata } from 'next';
import { Editor, SavedTargetEditor } from '@/components/builder/Editor';
import { isResumeTemplate } from '@/lib/resume-templates';
import { notFound } from 'next/navigation';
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

  // Old bookmarks may carry a job or a cover-letter return. All new documents use the same studio.
  const first = (v: string | string[] | undefined) => (typeof v === 'string' ? v.trim() : '');
  const targetId = [q.target, q.targetId, q.targetJobId, q.targetCareerId, q.jobId].map(first).find(Boolean);
  const mode = first(q.start);
  const start = ['create', 'import', 'paste', 'scan', 'target', 'sample', 'demo', 'preview', 'drafts'].includes(mode)
    ? mode
    : '';
  const props = {
    layout: (q.template === 'portfolio' ? 'portfolio' : isResumeTemplate(q.template) ? 'standard' : 'application') as
      | 'portfolio'
      | 'standard'
      | 'application',
    theme: isResumeTemplate(q.template) ? q.template : ('classic' as const),
    start: start === 'create' ? '' : start,
    role: first(q.role).slice(0, 100),
    forLetter: q.returnTo === '/workspace/cover-letters/new',
  };
  const key = JSON.stringify([props, targetId]);
  return targetId && !['drafts', 'scan'].includes(start) ? (
    <SavedTargetEditor key={key} {...props} targetId={targetId} />
  ) : (
    <Editor key={key} {...props} />
  );
}
