import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Sign-in issue | AI Career Test',
  robots: { index: false, follow: false },
};

const messages: Record<string, string> = {
  access_denied: 'Google sign-in was cancelled. No account changes were made.',
  invalid_request: 'The sign-in response was incomplete. Please start again.',
  invalid_state: 'The sign-in link expired. Please start again for your security.',
  csrf: 'The sign-in security check failed. Please start again in the same browser.',
};

export default async function AuthErrorPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error = 'oauth_callback_failed' } = await searchParams;
  const message = messages[error] || 'Google sign-in could not be completed. Please try again.';
  return (
    <main id="main" className="section">
      <section className="shell prose panel result-state">
        <p className="eyebrow">Secure sign-in</p>
        <h1>We could not sign you in</h1>
        <p role="alert">{message}</p>
        <div className="test-actions">
          <Link className="btn btn-primary" href="/">Try Google sign-in again</Link>
          <Link className="btn btn-secondary" href="/test">Return to your free test</Link>
        </div>
        <p className="muted">If this keeps happening, contact support@aicareertest.work and include the error code: <code>{error.slice(0, 80)}</code>.</p>
      </section>
    </main>
  );
}
