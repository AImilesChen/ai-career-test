import type { Metadata } from 'next';
import { GrowthPlan } from '@/components/growth/GrowthWorkspace';
export const metadata: Metadata = { title: 'Private Growth Plan | AI Career Test', robots: { index: false, follow: false } };
type Props = { params: Promise<{ plan_id: string }> };
export default async function GrowthPlanPage({ params }: Props) { const { plan_id } = await params; return <GrowthPlan planId={plan_id} />; }
