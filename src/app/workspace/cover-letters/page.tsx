import type { Metadata } from 'next';
import { CoverLetterProjectList } from '@/components/journey/PrivateCoverLetterBuilder';
export const metadata: Metadata = { title: 'Private Cover Letters | AI Career Test', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default function Page() { return <CoverLetterProjectList />; }
