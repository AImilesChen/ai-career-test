import Link from 'next/link';
import { localTask } from '@/lib/continuation';

export const metadata = { title: 'Sign in again', robots: { index: false, follow: false } };

export default async function AuthError({ searchParams }: { searchParams: Promise<{back?: string}> }) {
  const back = localTask((await searchParams).back);
  return <main id="main" className="section"><section className="shell prose panel">
    <p className="eyebrow">Account access</p>
    <h1>Sign-in wasn’t completed</h1>
    <p>The sign-in window may have closed or expired. Try again to continue with your account.</p>
    <div className="task-actions">
      <a href={'/v1/auth/google/start?return_to=' + encodeURIComponent(back || '/workspace')} className="btn btn-primary">Try Google sign-in again</a>
      <Link href={back || '/'} className="btn btn-secondary">{back ? 'Return to my task' : 'Back to home'}</Link>
    </div>
  </section></main>;
}
