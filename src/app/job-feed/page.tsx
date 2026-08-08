import type { Metadata } from 'next';
import { JobFeedClient } from '@/components/JobFeedClient';

export const metadata: Metadata = { title: 'Curated Job Feed', robots: { index: false, follow: false } };

export default async function JobFeedPage({ searchParams }: { searchParams: Promise<{ assessmentId?: string; returnTo?: string }> }) {
  const { assessmentId, returnTo: requestedReturn } = await searchParams;
  const returnTo = requestedReturn === '/workspace/cover-letters/new' ? requestedReturn : undefined;
  return assessmentId
    ? <JobFeedClient assessmentId={assessmentId} returnTo={returnTo} />
    : <main id="main" className="section"><div className="shell prose panel"><h1>Job Feed</h1><p>Open Job Feed from an entitled assessment result or workspace link.</p></div></main>;
}
