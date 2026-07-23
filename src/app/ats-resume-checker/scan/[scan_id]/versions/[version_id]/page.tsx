import type { Metadata } from 'next';
import { VersionExportView } from '@/components/resume/VersionExportView';
export const metadata: Metadata = { title: 'Resume Version & Export', robots: { index: false, follow: false } };
export default async function VersionPage({ params }: { params: Promise<{ scan_id: string; version_id: string }> }) { const { scan_id, version_id } = await params; return <VersionExportView scanId={scan_id} versionId={version_id} />; }
