import { paidOption } from '@/lib/continuation';
import type { Metadata } from 'next';
import { ResultView } from '@/components/ResultView';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return {
    title: 'Your Career Test Results',
    robots: { index: false, follow: false },
    alternates: { canonical: `/results/${encodeURIComponent(id)}` },
  };
}

export default async function ResultPage({ params, searchParams }: { searchParams: Promise<{plan?: string}>; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResultView id={id} plan={paidOption((await searchParams).plan)} />;
}
