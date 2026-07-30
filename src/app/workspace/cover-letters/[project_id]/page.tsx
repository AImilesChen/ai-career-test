import type { Metadata } from 'next';
import { CoverLetterEditor } from '@/components/journey/PrivateCoverLetterBuilder';
export const metadata: Metadata = { title: 'Private Cover Letter | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ project_id: string }> }) { const { project_id } = await params; return <CoverLetterEditor projectId={project_id} />; }
