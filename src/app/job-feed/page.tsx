import Link from 'next/link';
import type { Metadata } from 'next';
import { JobFeedClient } from '@/components/JobFeedClient';

export const metadata: Metadata = { title: 'Curated Job Feed', robots: { index: false, follow: false } };

export default async function JobFeedPage({ searchParams }: { searchParams: Promise<{ assessmentId?: string; returnTo?: string }> }) {
  const { assessmentId, returnTo: requestedReturn } = await searchParams;
  const returnTo = requestedReturn === '/workspace/cover-letters/new' ? requestedReturn : undefined;
  return assessmentId
    ? <JobFeedClient assessmentId={assessmentId} returnTo={returnTo} />
    : <main id="main" className="section"><div className="shell prose panel"><h1>Job Feed</h1><p>Choose a career report to see openings related to your matches.</p><Link className="btn btn-primary" href={returnTo ? '/workspace?tab=jobs&returnTo=' + encodeURIComponent(returnTo) : '/workspace?tab=jobs'}>Choose my report</Link> <Link className="text-link" href="/test">Take the free test</Link></div></main>;
}
