import type { Metadata } from 'next';
import { GrowthLibrary } from '@/components/growth/GrowthWorkspace';
export const metadata: Metadata = { title: 'Career Library | AI Career Test', robots: { index: false, follow: false } };
export default function GrowthLibraryPage() { return <GrowthLibrary kind="career" />; }
