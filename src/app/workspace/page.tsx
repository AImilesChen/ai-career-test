import type { Metadata } from 'next';
import { ResumeWorkspace } from '@/components/resume/ResumeWorkspace';
export const metadata: Metadata = { title: 'Private Career Workspace', robots: { index: false, follow: false } };
export default function WorkspacePage() { return <ResumeWorkspace />; }
