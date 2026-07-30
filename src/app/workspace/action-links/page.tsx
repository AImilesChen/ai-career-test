import type { Metadata } from 'next';
import { ActionLinks } from '@/components/journey/PrivatePractice';
export const metadata: Metadata = { title: 'Private Action Links | AI Career Test', robots: { index: false, follow: false } };
export default function Page() { return <ActionLinks />; }
