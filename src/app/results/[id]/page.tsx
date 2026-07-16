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

export default async function ResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout_session_id?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  return <ResultView id={id} checkoutSessionId={query.checkout_session_id} />;
}
