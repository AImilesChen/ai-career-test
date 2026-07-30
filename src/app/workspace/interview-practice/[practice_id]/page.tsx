import type { Metadata } from 'next';
import { PracticeEditor } from '@/components/journey/PrivatePractice';
export const metadata: Metadata = { title: 'Private Interview Practice | AI Career Test', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ practice_id: string }> }) { const { practice_id } = await params; return <PracticeEditor practiceId={practice_id} />; }
