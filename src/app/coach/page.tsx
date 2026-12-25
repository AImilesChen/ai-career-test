import type { Metadata } from 'next';
import Link from 'next/link';
import { CoachClient } from '@/components/CoachClient';

export const metadata: Metadata = { title: 'Career Coach', robots: { index: false, follow: false } };

export default async function CoachPage({ searchParams }: { searchParams: Promise<{ assessmentId?: string }> }) {
  const { assessmentId } = await searchParams;
  if (assessmentId) return <CoachClient assessmentId={assessmentId} />;
  return <main id="main" className="coach-main">
    <div className="shell coach-shell">
      <section className="coach-locked coach-entry" aria-labelledby="coach-entry-title">
        <p className="eyebrow">Assessment-linked guidance</p>
        <h1 id="coach-entry-title">Open Career Coach from your report</h1>
        <p>Career Coach uses the career direction from an entitled assessment. Open one of your reports to start or continue its five included structured sessions.</p>
        <div className="coach-entry-actions">
          <Link className="btn btn-primary" href="/workspace?tab=coach">Choose my report</Link>
          <Link className="btn btn-secondary" href="/test">Take the career test</Link>
        </div>
      </section>
    </div>
  </main>;
}
