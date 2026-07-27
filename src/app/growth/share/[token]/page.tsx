import type { Metadata } from 'next';
import { GrowthShare } from '@/components/growth/GrowthWorkspace';
export const metadata: Metadata = { title: 'Shared Progress Card | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
type Props = { params: Promise<{ token: string }> };
export default async function GrowthSharePage({ params }: Props) { const { token } = await params; return <GrowthShare token={token} />; }
