import type { Metadata } from 'next';
import { GrowthHome } from '@/components/growth/GrowthWorkspace';
export const metadata: Metadata = { title: 'Career Growth Workspace', robots: { index: false, follow: false } };
export default function GrowthPage() { return <GrowthHome />; }
