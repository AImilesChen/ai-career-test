import type { Metadata } from 'next';
import { ResumeScanView } from '@/components/resume/ResumeScanView';
export const metadata: Metadata = { title: 'Private Resume Scan', robots: { index: false, follow: false } };
export default async function ResumeScanPage({ params }: { params: Promise<{ scan_id: string }> }) { const { scan_id } = await params; return <ResumeScanView key={scan_id} scanId={scan_id} />; }
