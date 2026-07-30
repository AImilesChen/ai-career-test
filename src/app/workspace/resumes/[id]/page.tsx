import type { Metadata } from 'next';
import { ResumeEditor } from '@/components/journey/PrivateResumeBuilder';

export const metadata: Metadata = { title: 'Edit Private Resume | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResumeEditor projectId={id} />;
}
