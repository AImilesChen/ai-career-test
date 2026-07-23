import type { Metadata } from 'next';
import { TailoringReview } from '@/components/resume/TailoringReview';
export const metadata: Metadata = { title: 'Traceable Resume Tailoring', robots: { index: false, follow: false } };
export default async function TailoringPage({ params }: { params: Promise<{ scan_id: string }> }) { const { scan_id } = await params; return <TailoringReview scanId={scan_id} />; }
