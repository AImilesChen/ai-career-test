'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { trackCareerEvent } from '@/lib/analytics';
import { useSessionState } from './SessionProvider';

const AUTH_FLOW_KEY = 'ai-career-test-auth-flow';

export function AuthControls({ compact = false }: { compact?: boolean }) {
  const { session, status: state, setSession } = useSessionState();
  const user = session?.user ?? null;
  const [message, setMessage] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const callbackError = new URLSearchParams(window.location.search).get('auth_error');
    if (callbackError) setMessage('Google sign-in could not be completed. Please try again.');
  }, []);

  useEffect(() => {
    if (state === 'ready' && user && sessionStorage.getItem(AUTH_FLOW_KEY) === 'started') {
      sessionStorage.removeItem(AUTH_FLOW_KEY);
      trackCareerEvent('auth_complete', { source: 'google' });
    }
  }, [state, user]);

  useEffect(() => {
    if (!accountOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!accountMenu.current?.contains(event.target as Node)) setAccountOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountOpen(false);
    };
    window.addEventListener('pointerdown', closeOnOutsideClick);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsideClick);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountOpen]);

  function signIn() {
    setMessage('');
    try {
      sessionStorage.setItem(AUTH_FLOW_KEY, 'started');
      trackCareerEvent('auth_start', { source: 'google' });
      window.location.assign(api.googleAuthUrl(window.location.href));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sign-in is unavailable.');
    }
  }

  async function signOut() {
    setSigningOut(true);
    setMessage('');
    try {
      await api.logout();
      try { sessionStorage.removeItem('career:scan-return'); sessionStorage.removeItem('career:activation-return'); } catch { /* Storage may be disabled. */ }
      if (/^\/(workspace|results|growth|checkout|coach|job-feed|ats-resume-checker)(\/|$)/.test(window.location.pathname)) window.location.replace('/');
      setAccountOpen(false);
      setSession({ user: null, access: { resumeDirectionPack: 'required' } });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sign-out failed. Please try again.');
    } finally {
      setSigningOut(false);
    }
  }

  if (state === 'loading' || signingOut) return <span className="auth-status">Checking account…</span>;
  if (user) {
    const displayName = user.name || user.email;
    const capabilities = session?.capabilities;
    return (
      <div className="auth-controls auth-controls-signed-in">
        <Link className="btn btn-primary" href="/workspace">Workspace</Link>
        <div className="account-menu" ref={accountMenu}>
          <button
            type="button"
            className="account-menu-trigger"
            aria-label={`Account menu for ${displayName}`}
            aria-expanded={accountOpen}
            aria-controls="account-menu-panel"
            onClick={() => setAccountOpen((current) => !current)}
          >
            <span className="account-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase()}</span>
            <span className="account-name" title={user.email}>{displayName}</span>
            <span aria-hidden="true">⌄</span>
          </button>
          {accountOpen && (
            <div className="account-menu-panel" id="account-menu-panel" aria-label="Account actions">
              <span>Signed in as {displayName}</span>
              <small>{user.email}</small>
              {compact && <Link href="/workspace">My reports</Link>}
              {process.env.NEXT_PUBLIC_PRO_PREVIEW==='1'&&<Link href="/workspace?tab=membership" onClick={()=>setAccountOpen(false)}>Membership &amp; billing</Link>}
              {capabilities?.fullSiteAdmin && <Link href="/admin">Admin Console</Link>}
              {capabilities?.blog.canView && <Link href="/admin/blog">Blog CMS</Link>}
              {(capabilities?.blog.roles.includes('editor') || capabilities?.blog.roles.includes('admin')) && <Link href="/admin/blog/posts/new">New article</Link>}
              {capabilities?.blog.canManageAccess && <Link href="/admin/blog/access">Manage Blog Access</Link>}
              <button type="button" onClick={signOut}>Sign out</button>
            </div>
          )}
        </div>
        {message && <span role="alert" className="error">{message}</span>}
      </div>
    );
  }
  return (
    <div className="auth-controls">
      <button className="auth-sign-in" onClick={signIn}>Sign in</button>
      {!compact && <Link className="btn btn-primary" href="/test">Start Free Test</Link>}
      {message && <span role="alert" className="error">{message}</span>}
    </div>
  );
}
