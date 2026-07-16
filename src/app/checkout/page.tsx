import type { Metadata } from 'next';
import { CheckoutPreview } from '@/components/CheckoutPreview';

export const metadata: Metadata = {
  title: 'Review Your Report Option',
  robots: { index: false, follow: false },
  alternates: { canonical: '/checkout' },
};

export default async function Checkout({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; status?: string; session_id?: string; assessment_id?: string }>;
}) {
  const query = await searchParams;
  return (
    <main id="main" className="section">
      <div className="shell">
        <CheckoutPreview
          initial={query.plan ?? 'report'}
          assessmentId={query.assessment_id ?? ''}
          checkoutSessionId={query.session_id}
          returnStatus={query.status}
        />
      </div>
    </main>
  );
}
