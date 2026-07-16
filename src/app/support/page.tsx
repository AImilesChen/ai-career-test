import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Support — AI Career Test',
  description: 'Get help with sign-in, assessment results, one-time report purchases, PDF downloads, email delivery, or refund review.',
  alternates: { canonical: '/support' },
  openGraph: {
    title: 'Support — AI Career Test',
    description: 'Get help with your assessment, account, purchase, or report delivery.',
    url: '/support',
    type: 'website',
  },
};

export default function SupportPage() {
  const subject = encodeURIComponent('AI Career Test support request');
  const body = encodeURIComponent('Account email (if signed in):\nAssessment ID or order reference:\nWhat happened:\nWhat you expected:\n\nPlease do not include card details, passwords, verification codes, or API keys.');

  return (
    <main id="main" className="section">
      <div className="shell prose">
        <p className="eyebrow">Help and delivery support</p>
        <h1>Contact support</h1>
        <p className="page-intro">Use support for Google sign-in, an unavailable result, Stripe Test checkout, PDF generation or download, report email delivery, and refund review.</p>
        <a className="btn btn-primary" href={`mailto:support@aicareertest.work?subject=${subject}&body=${body}`}>Email support@aicareertest.work</a>

        <section>
          <h2>Include these details</h2>
          <ul>
            <li>The Google account email used for the purchase, if applicable.</li>
            <li>Your assessment ID, order reference, or Stripe transaction reference.</li>
            <li>What you clicked, the error shown, and when it happened.</li>
            <li>Whether the PDF download, transactional email, or both failed.</li>
          </ul>
          <p className="muted">Never send a full card number, CVC, password, one-time code, secret key, or identity document.</p>
        </section>

        <section>
          <h2>Quick checks</h2>
          <h3>Google sign-in</h3>
          <p>Retry from the same browser where you completed the assessment. Allow the redirect to accounts.google.com, then return to this site. If it fails, include the error code shown on the sign-in error page.</p>
          <h3>Paid report</h3>
          <p>Payment confirmation, PDF readiness, and email delivery are separate states. Open the verified order link first. If the PDF is ready but email failed, use the email retry action on the report page.</p>
          <h3>Refund review</h3>
          <p>Read the <Link href="/refund-policy">Refund Policy</Link>, then include the account email and transaction reference. A request is reviewed against the order and delivery record; sending the request does not itself confirm a refund.</p>
        </section>
      </div>
    </main>
  );
}
