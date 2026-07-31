import type { Metadata } from 'next';
import { PracticeList } from '@/components/journey/PrivatePractice';
export const metadata: Metadata = { title: 'Private Interview Practice', robots: { index: false, follow: false } };
export default function Page() { return <PracticeList />; }
