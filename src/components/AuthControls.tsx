'use client';

import { useEffect, useState } from 'react';
import { api, ApiError, type SessionUser } from '@/lib/api';

export function AuthControls() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [message, setMessage] = useState('');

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

  function signIn() {
    setMessage('');
    try {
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
      setUser(null);
      setState('ready');
    } catch (error) {
      setState('ready');
      setMessage(error instanceof Error ? error.message : 'Sign-out failed. Please try again.');
    }
  }

  if (state === 'loading') return <span className="auth-status">Checking account…</span>;
  if (user) {
    return (
      <div className="auth-controls">
        <span title={user.email}>{user.name || user.email}</span>
        <button className="btn btn-secondary" onClick={signOut}>Sign out</button>
        {message && <span role="alert" className="error">{message}</span>}
      </div>
    );
  }
  return (
    <div className="auth-controls">
      <button className="btn btn-secondary" onClick={signIn}>Continue with Google</button>
      {state === 'failed' && <span className="auth-note">Account status could not be checked.</span>}
      {message && <span role="alert" className="error">{message}</span>}
    </div>
  );
}
