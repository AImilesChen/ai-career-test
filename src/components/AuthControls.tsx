'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type SessionUser } from '@/lib/api';
import { trackCareerEvent } from '@/lib/analytics';

const AUTH_FLOW_KEY = 'ai-career-test-auth-flow';

export function AuthControls() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [message, setMessage] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const accountMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const callbackError = new URLSearchParams(window.location.search).get('auth_error');
    if (callbackError) setMessage('Google sign-in could not be completed. Please try again.');
    api
      .getSession()
      .then((session) => {
        if (active) {
          setUser(session.user);
          setState('ready');
          if (session.user && sessionStorage.getItem(AUTH_FLOW_KEY) === 'started') {
            sessionStorage.removeItem(AUTH_FLOW_KEY);
            trackCareerEvent('auth_complete', { source: 'google' });
          }
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setState('failed');
        if (error instanceof ApiError && error.status === 401) setMessage('Your session expired. Continue with Google to sign in again.');
        else if (error instanceof ApiError && error.status === 403) setMessage('This session is not authorized for the requested account.');
      });
    return () => {
      active = false;
    };
  }, []);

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
      setState('failed');
      setMessage(error instanceof Error ? error.message : 'Sign-in is unavailable.');
    }
  }

  async function signOut() {
    setState('loading');
    setMessage('');
    try {
      await api.logout();
      setAccountOpen(false);
      setUser(null);
      setState('ready');
    } catch (error) {
      setState('ready');
      setMessage(error instanceof Error ? error.message : 'Sign-out failed. Please try again.');
    }
  }

  if (state === 'loading') return <span className="auth-status">Checking account…</span>;
  if (user) {
    const displayName = user.name || user.email;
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
      <Link className="btn btn-primary" href="/test">Start Free Test</Link>
      {message && <span role="alert" className="error">{message}</span>}
    </div>
  );
}
