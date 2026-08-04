import type { Metadata } from 'next';
import { SavedJobsClient } from '@/components/SavedJobsClient';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Saved Jobs', robots: { index: false, follow: false } };
export default function Page() { return <SavedJobsClient />; }
