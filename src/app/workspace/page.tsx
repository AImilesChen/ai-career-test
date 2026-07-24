import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ResumeWorkspace } from '@/components/resume/ResumeWorkspace';

export const metadata: Metadata = { title: 'Private Career Workspace', robots: { index: false, follow: false } };

export default function WorkspacePage() {
  return <Suspense fallback={<main id="main" className="section"><div className="shell"><p role="status">Loading workspace…</p></div></main>}><ResumeWorkspace /></Suspense>;
}
