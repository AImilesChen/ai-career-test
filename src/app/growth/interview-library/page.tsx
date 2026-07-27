import type { Metadata } from 'next';
import { GrowthLibrary } from '@/components/growth/GrowthWorkspace';
export const metadata: Metadata = { title: 'Interview Library | AI Career Test', robots: { index: false, follow: false } };
export default function InterviewLibraryPage() { return <GrowthLibrary kind="interview" />; }
